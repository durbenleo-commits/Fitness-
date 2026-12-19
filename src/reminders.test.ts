import { describe, expect, it } from 'vitest';
import {
  DEFAULT_REMINDER_TIMES,
  MAX_REMINDER_TIMES,
  READ_QUEST,
  addDays,
  emptyState,
  makeCustomQuest,
  normalize,
  normalizeReminderTimes,
  parseReminderTime,
  rebuildDay,
  requiredQuests,
  setReading,
  type GameState,
  type Profile,
} from './game';
import { REMINDER_DAYS, isReminderId, planReminders, reminderId } from './reminders';

const TODAY = '2026-12-19';
const profile: Profile = { name: 'Leo', difficulty: 2, seasonDays: 66, startDate: '2026-12-01' };
const at = (h: number, m = 0, date = TODAY) => {
  const [y, mo, d] = date.split('-').map(Number);
  return new Date(y, mo - 1, d, h, m);
};

function stateWith(p: Partial<Profile> = {}, setup?: (s: GameState) => GameState): GameState {
  let s: GameState = { ...emptyState(), profile: { ...profile, ...p } };
  s = { ...s, days: { [TODAY]: rebuildDay(s, TODAY, 1) } };
  return setup ? setup(s) : s;
}

/** Tick off the required quests whose template is in `ids` (all when omitted). */
const tick = (s: GameState, date: string, ids?: string[]): GameState => ({
  ...s,
  days: {
    ...s.days,
    [date]: {
      ...s.days[date],
      quests: s.days[date].quests.map((q) => (!q.extra && (!ids || ids.includes(q.templateId)) ? { ...q, done: true } : q)),
    },
  },
});

/** A run of cleared days ending yesterday. */
function withStreak(s: GameState, days: number): GameState {
  let next = s;
  for (let i = 1; i <= days; i++) {
    const date = addDays(TODAY, -i);
    next = { ...next, days: { ...next.days, [date]: rebuildDay(next, date, 1) } };
    next = tick(next, date);
  }
  return next;
}

const forDate = (list: ReturnType<typeof planReminders>, date: string) =>
  list.filter((r) => r.at.getTime() >= at(0, 0, date).getTime() && r.at.getTime() < at(0, 0, addDays(date, 1)).getTime());

describe('reminder plan', () => {
  it('schedules nothing more today once every required quest is done, but keeps the next days', () => {
    const s = tick(stateWith(), TODAY);
    const plan = planReminders(s, at(8));
    expect(forDate(plan, TODAY)).toEqual([]);
    expect(forDate(plan, addDays(TODAY, 1))).toHaveLength(3);
  });

  it('extras do not matter: open extras alone get no reminder', () => {
    const s = tick(stateWith(), TODAY);
    expect(s.days[TODAY].quests.some((q) => q.extra && !q.done)).toBe(true);
    expect(forDate(planReminders(s, at(8)), TODAY)).toEqual([]);
  });

  it('only schedules the times still ahead today', () => {
    const plan = forDate(planReminders(stateWith(), at(13)), TODAY);
    expect(plan.map((r) => [r.at.getHours(), r.at.getMinutes()])).toEqual([
      [17, 0],
      [20, 30],
    ]);
    expect(forDate(planReminders(stateWith(), at(17)), TODAY).map((r) => r.at.getHours())).toEqual([20]);
    expect(forDate(planReminders(stateWith(), at(21)), TODAY)).toEqual([]);
  });

  it('schedules every time on the next days', () => {
    const plan = planReminders(stateWith(), at(21));
    for (let d = 1; d < REMINDER_DAYS; d++) expect(forDate(plan, addDays(TODAY, d))).toHaveLength(DEFAULT_REMINDER_TIMES.length);
    expect(forDate(plan, addDays(TODAY, REMINDER_DAYS))).toEqual([]);
    expect(plan).toHaveLength((REMINDER_DAYS - 1) * DEFAULT_REMINDER_TIMES.length);
  });

  it('uses stable, unique ids that can be told apart', () => {
    const a = planReminders(stateWith(), at(8));
    const b = planReminders(stateWith(), at(9));
    expect(a.map((r) => r.id)).toEqual(b.map((r) => r.id));
    expect(new Set(a.map((r) => r.id)).size).toBe(a.length);
    expect(a.every((r) => isReminderId(r.id) && r.id <= 2_147_483_647)).toBe(true);
    expect(reminderId('2026-12-19', 2)).toBe(202612192);
    expect(reminderId('2026-12-31', 0)).not.toBe(reminderId('2027-01-01', 0));
  });

  it('names what is still open today and the streak', () => {
    const s = withStreak(tick(stateWith(), TODAY, ['steps', 'squats', READ_QUEST]), 12);
    const [first, last] = forDate(planReminders(s, at(16)), TODAY);
    const pushups = s.days[TODAY].quests.find((q) => q.templateId === 'pushups')!.title;
    const plank = s.days[TODAY].quests.find((q) => q.templateId === 'plank')!.title;
    expect(first.title).toBe('Pflicht-Quests offen');
    expect(first.body).toBe(`Noch offen: ${pushups}, ${plank}. Deine Serie: 12 Tage.`);
    expect(last.title).toBe('Letzte Chance heute');
    expect(last.body).toBe(`Noch offen: ${pushups}, ${plank}. Sonst reißt deine Serie von 12 Tagen.`);
  });

  it('shortens a long list of open quests', () => {
    const plan = forDate(planReminders(stateWith(), at(8)), TODAY);
    expect(plan[0].body).toMatch(/und 2 weitere\./);
  });

  it('does not list reading when it is switched off', () => {
    const s = stateWith({ reading: false });
    expect(requiredQuests(s.days[TODAY]).some((q) => q.templateId === READ_QUEST)).toBe(false);
    const readTitle = rebuildDay({ ...s, profile: { ...profile } }, TODAY, 1).quests.find((q) => q.templateId === READ_QUEST)!.title;
    for (const r of forDate(planReminders(tick(s, TODAY, ['steps']), at(8)), TODAY)) expect(r.body).not.toContain(readTitle);
    // switching off later removes the open reading quest from today too
    const off = setReading(tick(stateWith(), TODAY, ['steps', 'pushups', 'squats', 'plank']), TODAY, false);
    expect(forDate(planReminders(off, at(8)), TODAY)).toEqual([]);
  });

  it('daily custom quests count as required', () => {
    const own = makeCustomQuest({ title: 'Meditieren', icon: 'stretch', attr: 'beweglichkeit', unit: 'min', amount: 5, daily: true });
    let s: GameState = { ...emptyState(), profile, customQuests: [own] };
    s = { ...s, days: { [TODAY]: rebuildDay(s, TODAY, 1) } };
    s = tick(s, TODAY, ['steps', 'pushups', 'squats', 'plank', READ_QUEST]);
    const plan = forDate(planReminders(s, at(8)), TODAY);
    expect(plan).toHaveLength(3);
    expect(plan[0].body).toContain('Meditieren');
  });

  it('mentions the streak at risk only on the last slot of tomorrow after a cleared today', () => {
    const s = withStreak(tick(stateWith(), TODAY), 4);
    const tomorrow = forDate(planReminders(s, at(8)), addDays(TODAY, 1));
    expect(tomorrow[2].title).toBe('Letzte Chance heute');
    expect(tomorrow[2].body).toBe('Sonst reißt deine Serie von 5 Tagen.');
    expect(tomorrow[0].title).not.toBe(tomorrow[1].title);
    const later = forDate(planReminders(s, at(8)), addDays(TODAY, 2));
    expect(later[2].body).not.toContain('Serie von');
  });

  it('plans nothing when switched off, without times or without a profile', () => {
    expect(planReminders(stateWith({ reminders: false }), at(8))).toEqual([]);
    expect(planReminders(stateWith({ reminderTimes: [] }), at(8))).toEqual([]);
    expect(planReminders(emptyState(), at(8))).toEqual([]);
  });

  it('uses the player times, cleaned', () => {
    const plan = forDate(planReminders(stateWith({ reminderTimes: ['19:00', '7:15', 'x', '19:00'] }), at(6)), TODAY);
    expect(plan.map((r) => `${r.at.getHours()}:${r.at.getMinutes()}`)).toEqual(['7:15', '19:0']);
  });
});

describe('reminder settings', () => {
  it('parses times of day', () => {
    expect(parseReminderTime('7:05')).toBe('07:05');
    expect(parseReminderTime('20:30:00')).toBe('20:30');
    expect(parseReminderTime('24:00')).toBeNull();
    expect(parseReminderTime('12:60')).toBeNull();
    expect(parseReminderTime('')).toBeNull();
    expect(parseReminderTime(1200)).toBeNull();
  });

  it('sorts, removes duplicates and invalid times, and keeps at most five', () => {
    expect(normalizeReminderTimes(['20:30', '08:00', '8:00', 'nope', '12:00'])).toEqual(['08:00', '12:00', '20:30']);
    expect(normalizeReminderTimes(['06:00', '07:00', '08:00', '09:00', '10:00', '11:00'])).toHaveLength(MAX_REMINDER_TIMES);
    expect(normalizeReminderTimes(undefined)).toEqual(DEFAULT_REMINDER_TIMES);
    expect(normalizeReminderTimes('12:00')).toEqual(DEFAULT_REMINDER_TIMES);
    expect(normalizeReminderTimes([])).toEqual([]);
  });

  it('old saves load with reminders on at the default times', () => {
    const old = JSON.parse(JSON.stringify({ ...emptyState(), profile }));
    const loaded = normalize(old);
    expect(loaded.profile?.reminders).toBe(true);
    expect(loaded.profile?.reminderTimes).toEqual(DEFAULT_REMINDER_TIMES);
    const off = normalize({ ...emptyState(), profile: { ...profile, reminders: false, reminderTimes: ['21:00', 'bad', '09:00'] } });
    expect(off.profile?.reminders).toBe(false);
    expect(off.profile?.reminderTimes).toEqual(['09:00', '21:00']);
    expect(normalize(emptyState()).profile).toBeNull();
  });
});
