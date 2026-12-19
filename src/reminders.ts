// Reminder planning: which phone notifications to schedule while the required quests are open.
// Pure: the platform side (Capacitor LocalNotifications) lives in notifications.ts.
// No JS runs in the background on Android, so the app plans a week ahead and replans on every change.
import {
  DAY_CLEAR_BONUS,
  addDays,
  currentStreak,
  isCleared,
  reminderTimesOf,
  remindersOn,
  requiredQuests,
  toDateKey,
  type GameState,
} from './game';

/** Today plus the next days that get reminders (those days may not be opened at all). */
export const REMINDER_DAYS = 7;
/** How many open quests the text names before it says "und N weitere". */
const MAX_NAMED = 3;

export interface PlannedReminder {
  id: number; // stable: see reminderId
  at: Date; // local time
  title: string;
  body: string;
}

/** Stable id for a date ("YYYY-MM-DD") and the slot (index of the time in the sorted list): YYYYMMDD·10 + slot. */
export const reminderId = (date: string, slot: number) => Number(date.replace(/-/g, '')) * 10 + slot;

/** Whether a pending notification id belongs to a reminder (fits Android's 32-bit ids). */
export const isReminderId = (id: number) => Number.isInteger(id) && id >= 100_000_000 && id <= 2_147_483_647;

const tage = (n: number) => (n === 1 ? '1 Tag' : `${n} Tage`);
/** Dative, after "von": "von 1 Tag", "von 12 Tagen". */
const tagen = (n: number) => (n === 1 ? '1 Tag' : `${n} Tagen`);

function atTime(date: string, time: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  const [h, min] = time.split(':').map(Number);
  return new Date(y, m - 1, d, h, min, 0, 0);
}

function openList(titles: string[]): string {
  if (titles.length <= MAX_NAMED) return titles.join(', ');
  return `${titles.slice(0, MAX_NAMED).join(', ')} und ${titles.length - MAX_NAMED} weitere`;
}

/** Text for today: names what is still open. */
function todayText(open: string[], streak: number, last: boolean): Pick<PlannedReminder, 'title' | 'body'> {
  const what = open.length ? `Noch offen: ${openList(open)}.` : 'Deine Pflicht-Quests sind noch offen.';
  if (last) {
    return {
      title: 'Letzte Chance heute',
      body: streak > 0 ? `${what} Sonst reißt deine Serie von ${tagen(streak)}.` : `${what} Schaff heute den Tagesbonus.`,
    };
  }
  return {
    title: 'Pflicht-Quests offen',
    body: streak > 0 ? `${what} Deine Serie: ${tage(streak)}.` : `${what} Hol dir ${DAY_CLEAR_BONUS} Bonus-XP.`,
  };
}

/** Text for a later day: nothing is known about it yet, so a general nudge that changes by slot. */
function laterText(slot: number, slots: number, streak: number): Pick<PlannedReminder, 'title' | 'body'> {
  if (slot === slots - 1) {
    return {
      title: 'Letzte Chance heute',
      body: streak > 0 ? `Sonst reißt deine Serie von ${tagen(streak)}.` : 'Erledige deine Pflicht-Quests und starte eine neue Serie.',
    };
  }
  if (slot === 0) return { title: 'Deine Quests warten', body: `Die Pflicht-Quests von heute sind noch offen. Hol dir ${DAY_CLEAR_BONUS} Bonus-XP.` };
  return { title: 'Noch nicht erledigt', body: 'Ein paar Minuten reichen für den Anfang. Deine Pflicht wartet.' };
}

/**
 * The reminders to schedule from `now` on. Today: only times still ahead, and none at all once the
 * required quests are done (the same rule as the day-clear bonus, `isCleared`). The next
 * REMINDER_DAYS - 1 days: every time, because they only fire if the app was not opened since.
 */
export function planReminders(state: GameState, now: Date): PlannedReminder[] {
  const profile = state.profile;
  if (!profile || !remindersOn(profile)) return [];
  const times = reminderTimesOf(profile);
  if (!times.length) return [];
  const today = toDateKey(now);
  const day = state.days[today];
  const clearedToday = isCleared(day);
  const streak = currentStreak(state, today);
  const open = requiredQuests(day)
    .filter((q) => !q.done)
    .map((q) => q.title);

  const out: PlannedReminder[] = [];
  for (let d = 0; d < REMINDER_DAYS; d++) {
    if (d === 0 && clearedToday) continue;
    const date = addDays(today, d);
    // A later day only still has a streak to lose if every day before it was cleared: tomorrow after a cleared
    // today. Later days fire only if the app was not opened in between, so nothing was cleared then.
    const laterStreak = d === 1 && clearedToday ? streak : 0;
    times.forEach((time, slot) => {
      const at = atTime(date, time);
      if (at.getTime() <= now.getTime()) return;
      const text = d === 0 ? todayText(open, streak, slot === times.length - 1) : laterText(slot, times.length, laterStreak);
      out.push({ id: reminderId(date, slot), at, ...text });
    });
  }
  return out;
}
