import { describe, expect, it } from 'vitest';
import { inverseQuarter, rotateLandmarks } from './orientation';
import { PRESENCE, SCANNABLE, markShallow, resetForTurn, STRETCH, STRETCH_FOCUS, STRETCH_POSES, STRETCH_POSE_MS, angle, bodyView, facing, initialScan, missingParts, scanAmount, scanSpec, settleView, step, trackStep, viewNeed, type Point, type RepTrack, type ScanState } from './pose';

/** 33 landmarks, all visible, with some overrides. */
function pose(over: Record<number, readonly [number, number]>, visibility = 1): Point[] {
  const lm: Point[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility }));
  for (const [i, [x, y]] of Object.entries(over)) lm[Number(i)] = { x, y, visibility };
  return lm;
}

// side view, body horizontal; both sides identical
const plankBody = { 11: [0.3, 0.5], 12: [0.3, 0.5], 23: [0.6, 0.52], 24: [0.6, 0.52], 25: [0.75, 0.54], 26: [0.75, 0.54], 27: [0.9, 0.55], 28: [0.9, 0.55] } as const;
const armsStraight = { 13: [0.3, 0.62], 14: [0.3, 0.62], 15: [0.3, 0.74], 16: [0.3, 0.74] } as const;
const armsBent = { 13: [0.2, 0.55], 14: [0.2, 0.55], 15: [0.3, 0.6], 16: [0.3, 0.6] } as const;

/**
 * Test frames are beats of `dtMs` (100 ms). The camera delivers about 30 frames a second and the
 * body moves continuously in between, while the detectors smooth the landmarks and hold back
 * sudden jumps (see smoothLandmarks). So each beat is fed as SUB frames, moving in a straight line
 * from the previous beat's pose (a missing person stays missing); the beat's own pose lands at
 * i × dtMs, so times and hold durations are the same as frame by frame.
 */
const SUB = 3;
const lerp = (a: Point[], b: Point[], k: number): Point[] =>
  b.map((p, i) => ({ x: a[i].x + k * (p.x - a[i].x), y: a[i].y + k * (p.y - a[i].y), visibility: (a[i].visibility ?? 1) + k * ((p.visibility ?? 1) - (a[i].visibility ?? 1)) }));
function play(exercise: string, frames: (Point[] | undefined)[], dtMs = 100, easy = false, from?: ScanState) {
  let s = from ?? initialScan(exercise);
  let prev: Point[] | undefined;
  frames.forEach((f, i) => {
    for (let j = i === 0 ? SUB : 1; j <= SUB; j++) {
      const lm = f && prev && j < SUB ? lerp(prev, f, j / SUB) : f;
      s = step(s, lm, i * dtMs - ((SUB - j) * dtMs) / SUB, 1, easy);
    }
    prev = f;
  });
  return s;
}
const run = (exercise: string, frames: Point[][], dtMs = 100) => play(exercise, frames, dtMs);
/** Frame by frame, without in-between frames: for single-frame outliers at camera speed. */
function runRaw(exercise: string, frames: Point[][], dtMs = 100) {
  let s = initialScan(exercise);
  frames.forEach((f, i) => (s = step(s, f, i * dtMs)));
  return s;
}

describe('geometry', () => {
  it('measures angles', () => {
    expect(angle({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 })).toBeCloseTo(180);
    expect(angle({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 })).toBeCloseTo(90);
  });
});

describe('push-ups', () => {
  const up = pose({ ...plankBody, ...armsStraight });
  const down = pose({ ...plankBody, ...armsBent });

  /** Side view with the elbow bent to `deg` (upper arm turned towards the head, forearm straight down). */
  const armsAt = (deg: number) => {
    const phi = ((180 - deg) * Math.PI) / 180;
    const e = [0.3 - 0.12 * Math.sin(phi), 0.5 + 0.12 * Math.cos(phi)] as const;
    const w = [e[0], e[1] + 0.12] as const;
    return pose({ ...plankBody, 13: e, 14: e, 15: w, 16: w });
  };

  it('counts down to about 110° at the elbow, but not half reps', () => {
    const at105 = armsAt(105);
    const s = run('pushups', [...times(up, 6), ...times(at105, 6), ...times(up, 6), ...times(at105, 6), ...times(up, 6)]);
    expect(s.reps).toBe(2);
    expect(s.shallowT).toBeUndefined();
    const half = run('pushups', [...times(up, 6), ...times(armsAt(122), 6), ...times(up, 6), ...times(armsAt(122), 6), ...times(up, 6)]);
    expect(half.reps).toBe(0);
    expect(half.shallowT).toBeGreaterThan(0); // "Zu flach" hint
    const tiny = run('pushups', [...times(up, 6), ...times(armsAt(140), 6), ...times(up, 6)]);
    expect(tiny.reps).toBe(0);
    expect(tiny.shallowT).toBeUndefined();
  });

  it('counts the same with the camera picture turned by 90° and turned back', () => {
    const frames = [...times(up, 6), ...times(down, 6), ...times(up, 6), ...times(down, 6), ...times(up, 6)];
    // the phone lies in landscape: the raw picture is turned; Scanner turns the landmarks back
    const turned = frames.map((f) => rotateLandmarks(f, 3, 1).lm);
    const upright = turned.map((f) => rotateLandmarks(f, inverseQuarter(3), 1).lm);
    expect(run('pushups', upright).reps).toBe(2);
  });

  it('starts over after a turn but keeps what was counted', () => {
    const s = run('pushups', [...times(up, 6), ...times(down, 6), ...times(up, 6)]);
    expect(s.reps).toBe(1);
    const r = resetForTurn(s);
    expect(r).toMatchObject({ reps: 1, phase: 'unknown', lmSmooth: undefined, viewLock: undefined, dip: undefined });
    expect(run('pushups', [...times(up, 6), ...times(down, 6), ...times(up, 6)]).reps).toBe(1);
  });

  it('marks shallow reps only from a top', () => {
    const base = { ...initialScan('pushups'), lastT: 500 };
    const atUp = { ...base, phase: 'up' as const };
    expect(markShallow(atUp, atUp, 125, 130, 150).dip).toBe(125);
    const dipped = { ...atUp, dip: 125 };
    expect(markShallow(dipped, { ...dipped }, 155, 130, 150)).toMatchObject({ dip: undefined, shallowT: 500 });
    expect(markShallow(dipped, { ...dipped, phase: 'down' }, 100, 130, 150).dip).toBeUndefined();
    expect(markShallow(base, base, 125, 130, 150).dip).toBeUndefined(); // phase unknown
  });

  it('counts full reps only', () => {
    // 0.6 s per phase (a rep of 1.2 s); faster, single-frame flips are no reps (see 'rep guards')
    const s = run('pushups', [...times(up, 6), ...times(down, 6), ...times(up, 6), ...times(down, 6), ...times(up, 6), ...times(down, 6)]);
    expect(s.reps).toBe(2); // the third one never came back up
  });

  it('ignores arm bends while standing', () => {
    const standing = { 11: [0.5, 0.3], 12: [0.5, 0.3], 23: [0.5, 0.6], 24: [0.5, 0.6] } as const;
    const s = run('pushups', [pose({ ...standing, ...armsStraight }), pose({ ...standing, ...armsBent }), pose({ ...standing, ...armsStraight })]);
    expect(s.reps).toBe(0);
  });

  it('does not count when the body is not clearly visible', () => {
    const s = run('pushups', [pose({ ...plankBody, ...armsStraight }, 0.2), pose({ ...plankBody, ...armsBent }, 0.2), pose({ ...plankBody, ...armsStraight }, 0.2)]);
    expect(s.reps).toBe(0);
    expect(s.bodyVisible).toBe(false);
  });
});

describe('squats', () => {
  // side view; the shoulders come down with the hips (leaning forward a little)
  const stand = pose({ 11: [0.5, 0.2], 12: [0.5, 0.2], 23: [0.5, 0.5], 24: [0.5, 0.5], 25: [0.5, 0.7], 26: [0.5, 0.7], 27: [0.5, 0.9], 28: [0.5, 0.9] });
  const deep = pose({ 11: [0.4, 0.43], 12: [0.4, 0.43], 23: [0.3, 0.7], 24: [0.3, 0.7], 25: [0.5, 0.7], 26: [0.5, 0.7], 27: [0.5, 0.9], 28: [0.5, 0.9] });
  it('counts down-and-up cycles', () => {
    const rep = [...times(deep, 6), ...times(stand, 6)];
    expect(run('squats', [stand, stand, ...rep, ...rep]).reps).toBe(2);
  });
});

describe('jumping jacks', () => {
  const closed = pose({ 11: [0.45, 0.3], 12: [0.55, 0.3], 15: [0.44, 0.5], 16: [0.56, 0.5], 27: [0.48, 0.9], 28: [0.52, 0.9] });
  const open = pose({ 11: [0.45, 0.3], 12: [0.55, 0.3], 15: [0.35, 0.1], 16: [0.65, 0.1], 27: [0.35, 0.9], 28: [0.65, 0.9] });
  it('counts open-close cycles', () => {
    expect(run('jacks', cycle(closed, open, 2, 5)).reps).toBe(2);
    // one frame per position (0.2 s per jack) is too fast for a real jumping jack
    expect(run('jacks', [closed, open, closed, open, closed, open]).reps).toBe(0);
  });
});

describe('holds', () => {
  it('only times the plank while the body is straight', () => {
    const good = pose({ ...plankBody, ...armsStraight });
    const sagging = pose({ ...plankBody, 23: [0.6, 0.7], 24: [0.6, 0.7] });
    const s = run('plank', [...Array(21).fill(good), ...Array(10).fill(sagging)]);
    expect(scanAmount(s)).toBe(2); // 20 good intervals of 100 ms
  });
});

// ---------- added exercises, easier variants, presence mode ----------

const both = (pts: Record<string, readonly [number, number]>) => {
  // the same point for the left and the right side: { shoulder: [x, y] } → { 11: .., 12: .. }
  const idx: Record<string, [number, number]> = { shoulder: [11, 12], elbow: [13, 14], wrist: [15, 16], hip: [23, 24], knee: [25, 26], ankle: [27, 28], nose: [0, 0] };
  const out: Record<number, readonly [number, number]> = {};
  for (const [k, p] of Object.entries(pts)) for (const i of idx[k]) out[i] = p;
  return out;
};
const times = (f: Point[], n: number) => Array<Point[]>(n).fill(f);
const cycle = (a: Point[], b: Point[], reps: number, n = 6) => [...times(a, n), ...Array.from({ length: reps }, () => [...times(b, n), ...times(a, n)]).flat()];
const runEasy = (exercise: string, frames: Point[][], easy: boolean) => play(exercise, frames, 100, easy);

describe('sit-ups', () => {
  const lying = pose(both({ shoulder: [0.2, 0.8], hip: [0.5, 0.8], knee: [0.65, 0.7] }));
  const up = pose(both({ shoulder: [0.5, 0.5], hip: [0.5, 0.8], knee: [0.65, 0.7] }));
  const half = pose(both({ shoulder: [0.285, 0.59], hip: [0.5, 0.8], knee: [0.65, 0.7] })); // hip angle ~102

  it('counts sitting up and lying back', () => {
    expect(run('situps', cycle(lying, up, 3)).reps).toBe(3);
  });
  it('counts half sit-ups only in easy mode', () => {
    expect(runEasy('situps', cycle(lying, half, 2), false).reps).toBe(0);
    expect(runEasy('situps', cycle(lying, half, 2), true).reps).toBe(2);
  });
  it('ignores bowing forward while standing', () => {
    const stand = pose(both({ shoulder: [0.5, 0.2], hip: [0.5, 0.5], knee: [0.5, 0.7] }));
    const bow = pose(both({ shoulder: [0.3, 0.6], hip: [0.5, 0.5], knee: [0.5, 0.7] })); // hip angle ~63°
    expect(run('situps', cycle(stand, bow, 2)).reps).toBe(0);
  });
});

describe('curls', () => {
  const body = { shoulder: [0.5, 0.3], hip: [0.5, 0.6], elbow: [0.5, 0.45] } as const;
  const straight = pose(both({ ...body, wrist: [0.5, 0.6] }));
  const curled = pose(both({ ...body, wrist: [0.45, 0.33] }));
  it('counts a rep when the arm straightens again', () => {
    expect(run('curls', cycle(straight, curled, 2)).reps).toBe(2);
    expect(run('curls', [...times(straight, 4), ...times(curled, 4)]).reps).toBe(0);
  });
  it('needs an upright body', () => {
    const bent = { shoulder: [0.3, 0.5], hip: [0.6, 0.55], elbow: [0.3, 0.6] } as const;
    const s = run('curls', cycle(pose(both({ ...bent, wrist: [0.3, 0.7] })), pose(both({ ...bent, wrist: [0.25, 0.52] })), 2));
    expect(s.reps).toBe(0);
  });
});

describe('shoulder press', () => {
  const head = { nose: [0.5, 0.2] } as const;
  const shoulders = { 11: [0.45, 0.3], 12: [0.55, 0.3] } as const;
  const start = pose({ ...both(head), ...shoulders, 15: [0.42, 0.35], 16: [0.58, 0.35] });
  const pressed = pose({ ...both(head), ...shoulders, 15: [0.42, 0.1], 16: [0.58, 0.1] });
  const half = pose({ ...both(head), ...shoulders, 15: [0.42, 0.25], 16: [0.58, 0.25] });
  it('counts a press when the hands come back down', () => {
    expect(run('press', cycle(start, pressed, 2)).reps).toBe(2);
  });
  it('does not count half presses', () => {
    expect(run('press', cycle(start, half, 3)).reps).toBe(0);
  });
});

describe('band rows', () => {
  const extended = pose(both({ shoulder: [0.4, 0.4], elbow: [0.55, 0.45], wrist: [0.7, 0.5] }));
  const pulled = pose(both({ shoulder: [0.4, 0.4], elbow: [0.3, 0.45], wrist: [0.4, 0.48] }));
  it('counts a rep on extension', () => {
    expect(run('rows', cycle(extended, pulled, 3)).reps).toBe(3);
  });
  it('needs the hands below the shoulders', () => {
    const ext = pose(both({ shoulder: [0.4, 0.6], elbow: [0.4, 0.45], wrist: [0.4, 0.3] }));
    const pull = pose(both({ shoulder: [0.4, 0.6], elbow: [0.28, 0.6], wrist: [0.38, 0.52] }));
    expect(run('rows', cycle(ext, pull, 2)).reps).toBe(0);
  });
});

// Australian pull-up from the side: hands on the bar at (0.4, 0.3), body inclined under it; pulled,
// the chest comes up to the bar (elbow about 70°) while the hands stay put.
const ausExt = pose(both({ shoulder: [0.4, 0.6], elbow: [0.4, 0.45], wrist: [0.4, 0.3], hip: [0.75, 0.68] }));
const ausPull = pose(both({ shoulder: [0.4, 0.472], elbow: [0.277, 0.386], wrist: [0.4, 0.3], hip: [0.75, 0.6] }));

describe('Australian pull-ups (easy pull-ups)', () => {
  it('count on the elbow angle only in easy mode', () => {
    expect(runEasy('pullups', cycle(ausExt, ausPull, 2), true).reps).toBe(2);
    expect(runEasy('pullups', cycle(ausExt, ausPull, 2), false).reps).toBe(0); // hands not above the nose
  });
  it('ignore moving only the arms while lying, and rows or curls standing upright', () => {
    // lying under the bar, the hands come down to the chest instead of the chest going up
    const handsDown = pose(both({ shoulder: [0.4, 0.6], elbow: [0.28, 0.6], wrist: [0.38, 0.52], hip: [0.75, 0.68] }));
    expect(runEasy('pullups', cycle(ausExt, handsDown, 3), true).reps).toBe(0);
    expectReps(film('pullups', alternate(row('ext'), row('pull'), 3), SIDE, true), 0);
    expectReps(film('pullups', alternate(curl(0), curl(140), 3), SIDE, true), 0);
  });
});

describe('kettlebell swings', () => {
  const body = { shoulder: [0.5, 0.3], hip: [0.5, 0.55] } as const;
  // hinged at the hips, the bell between the legs
  const bottom = pose(both({ shoulder: [0.3, 0.42], hip: [0.5, 0.55], wrist: [0.5, 0.65] }));
  const top = pose(both({ ...body, wrist: [0.7, 0.31] }));
  const half = pose(both({ ...body, wrist: [0.6, 0.45] }));
  it('counts a swing when the bell comes back down', () => {
    expect(run('swings', cycle(bottom, top, 2)).reps).toBe(2);
    expect(run('swings', cycle(bottom, half, 2)).reps).toBe(0);
  });
  it('ignores raising straight arms while standing upright (no hip hinge), from the front and the side', () => {
    const hanging = pose(both({ ...body, wrist: [0.5, 0.65] }));
    expect(run('swings', cycle(hanging, top, 3)).reps).toBe(0);
    const frontRaise = (r: number): Skel => ({ ...STAND, elbow: sym(10, 30 * Math.cos(rad(r)), 145 - 30 * Math.sin(rad(r))), wrist: sym(8, 57 * Math.cos(rad(r)), 145 - 57 * Math.sin(rad(r))) });
    expectReps(film('swings', alternate(STAND, frontRaise(0), 3), [...FRONT, 40, ...SIDE]), 0);
    expectReps(film('swings', alternate(frontRaise(80), frontRaise(0), 3), [...FRONT, 40, ...SIDE]), 0);
  });
});

describe('burpees', () => {
  const stand = pose(both({ shoulder: [0.5, 0.3], hip: [0.5, 0.55], knee: [0.5, 0.72], ankle: [0.5, 0.9] }));
  const plank = pose(both({ shoulder: [0.3, 0.6], hip: [0.6, 0.62] }));
  it('counts standing up after a plank', () => {
    // a burpee takes well over a second (see 'rep guards')
    expect(run('burpees', cycle(stand, plank, 2, 8)).reps).toBe(2);
  });
  it('does not count a crouch without the plank', () => {
    const crouch = pose(both({ shoulder: [0.45, 0.4], hip: [0.55, 0.5] }));
    expect(run('burpees', cycle(stand, crouch, 2)).reps).toBe(0);
  });
  it('does not count lying down and sitting up (not back on the feet), from the side and head-on', () => {
    expectReps(film('burpees', alternate(situp(0), situp(1), 3), SIDE), 0);
    expectReps(film('burpees', alternate(situp(0), situp(1), 3), [180]), 0); // phone at the feet
  });
});

describe('mountain climbers', () => {
  const body = { 11: [0.3, 0.5], 12: [0.3, 0.5], 23: [0.6, 0.52], 24: [0.6, 0.52], ...armsStraight } as const;
  const back = [0.75, 0.54] as const;
  const inn = [0.45, 0.6] as const;
  const leftIn = pose({ ...body, 25: inn, 26: back });
  const rightIn = pose({ ...body, 25: back, 26: inn });
  const bothBack = pose({ ...body, 25: back, 26: back });
  it('counts every knee drive, also when alternating fast', () => {
    const s = run('mountain', [...times(bothBack, 3), ...times(leftIn, 3), ...times(rightIn, 3), ...times(leftIn, 3), ...times(rightIn, 3), ...times(bothBack, 3)]);
    expect(s.reps).toBe(4);
  });
  it('needs a horizontal body', () => {
    const upright = { 11: [0.5, 0.2], 12: [0.5, 0.2], 23: [0.5, 0.5], 24: [0.5, 0.5] } as const;
    const s = run('mountain', cycle(pose({ ...upright, 25: [0.5, 0.75], 26: [0.5, 0.75] }), pose({ ...upright, 25: [0.6, 0.4], 26: [0.5, 0.75] }), 2));
    expect(s.reps).toBe(0);
  });
  it('needs the body held up on the hands: lying on the back and pulling the knees in does not count', () => {
    // shoulders on the floor, hands beside them
    const lying = { 11: [0.3, 0.8], 12: [0.3, 0.8], 23: [0.6, 0.8], 24: [0.6, 0.8], 13: [0.42, 0.8], 14: [0.42, 0.8], 15: [0.54, 0.8], 16: [0.54, 0.8] } as const;
    const s = run('mountain', [...times(pose({ ...lying, 25: [0.75, 0.8], 26: [0.75, 0.8] }), 3), ...[0, 1, 2].flatMap(() => [...times(pose({ ...lying, 25: [0.45, 0.65], 26: [0.75, 0.8] }), 3), ...times(pose({ ...lying, 25: [0.75, 0.8], 26: [0.45, 0.65] }), 3)])]);
    expect(s.reps).toBe(0);
  });
});

describe('easier variants', () => {
  it('counts knee push-ups', () => {
    const knees = { ...both({ shoulder: [0.3, 0.45], hip: [0.55, 0.53], knee: [0.7, 0.58], ankle: [0.85, 0.45] }) };
    const up = pose({ ...knees, ...both({ elbow: [0.3, 0.57], wrist: [0.3, 0.69] }) });
    const down = pose({ ...knees, ...both({ elbow: [0.2, 0.5], wrist: [0.3, 0.55] }) });
    expect(run('pushups', cycle(up, down, 2)).reps).toBe(2);
  });

  it('counts half squats only in easy mode', () => {
    const stand = pose(both({ shoulder: [0.5, 0.2], hip: [0.5, 0.5], knee: [0.5, 0.7], ankle: [0.5, 0.9] }));
    const halfSquat = pose(both({ shoulder: [0.4, 0.29], hip: [0.327, 0.6], knee: [0.5, 0.7], ankle: [0.5, 0.9] })); // knee ~120°
    expect(runEasy('squats', cycle(stand, halfSquat, 2), false).reps).toBe(0);
    expect(runEasy('squats', cycle(stand, halfSquat, 2), true).reps).toBe(2);
  });

  it('times a knee plank only in easy mode', () => {
    const kneePlank = pose(both({ shoulder: [0.3, 0.5], hip: [0.55, 0.53], knee: [0.75, 0.56], ankle: [0.85, 0.4] }));
    expect(scanAmount(runEasy('plank', times(kneePlank, 21), false))).toBe(0);
    expect(scanAmount(runEasy('plank', times(kneePlank, 21), true))).toBe(2);
  });

  it('accepts a higher wall sit in easy mode', () => {
    const high = pose(both({ hip: [0.347, 0.571], knee: [0.5, 0.7], ankle: [0.5, 0.9] })); // knee ~130°
    expect(scanAmount(runEasy('wallsit', times(high, 21), false))).toBe(0);
    expect(scanAmount(runEasy('wallsit', times(high, 21), true))).toBe(2);
  });
});

describe('presence mode', () => {
  it('only runs the timer while shoulders and hips are clearly visible', async () => {
    const { PRESENCE } = await import('./pose');
    const seen = pose(both({ shoulder: [0.5, 0.3], hip: [0.5, 0.6] }));
    const hidden = pose(both({ shoulder: [0.5, 0.3], hip: [0.5, 0.6] }), 0.2);
    let s = run(PRESENCE, [...times(seen, 21), ...times(hidden, 10)]);
    expect(scanAmount(s)).toBe(2);
    expect(s.bodyVisible).toBe(false);
    s = run(PRESENCE, [...times(seen, 21), ...times(hidden, 30), ...times(seen, 10)]);
    expect(scanAmount(s)).toBe(3); // 20 + 10 visible intervals
    expect(scanAmount(run(PRESENCE, [...times(seen, 5)]))).toBe(0);
    expect(step(initialScan(PRESENCE), undefined, 0).bodyVisible).toBe(false);
  });

  it('has setup texts for every scannable exercise and presence mode', async () => {
    const { SCANNABLE, scanSpec, PRESENCE } = await import('./pose');
    for (const id of ['situps', 'curls', 'press', 'rows', 'swings', 'burpees', 'mountain']) expect(SCANNABLE[id]).toBeDefined();
    expect(scanSpec(PRESENCE)?.kind).toBe('presence');
    expect(scanSpec('squats', true)?.cue).toBe('Halb in die Hocke, dann ganz aufrichten.');
    expect(scanSpec('curls', true)?.cue).toBe(SCANNABLE.curls.cue);
  });
});

describe('stretch routine', () => {
  // front view, standing; the person's left side (11, 13, …) has the larger x
  const stand = {
    0: [0.5, 0.15], 11: [0.55, 0.3], 12: [0.45, 0.3], 13: [0.57, 0.42], 14: [0.43, 0.42], 15: [0.58, 0.52], 16: [0.42, 0.52],
    23: [0.53, 0.55], 24: [0.47, 0.55], 25: [0.53, 0.72], 26: [0.47, 0.72], 27: [0.53, 0.9], 28: [0.47, 0.9],
  } as const;
  const P = {
    neutral: pose(stand),
    fold: pose({ ...stand, 15: [0.53, 0.8], 16: [0.47, 0.8] }),
    foldBentKnees: pose({ ...stand, 15: [0.53, 0.8], 16: [0.47, 0.8], 25: [0.62, 0.72], 26: [0.56, 0.72] }),
    bendLeft: pose({ ...stand, 11: [0.55, 0.34], 12: [0.45, 0.28], 16: [0.45, 0.05] }), // right arm up, left shoulder lower
    bendLeftWrongWay: pose({ ...stand, 11: [0.55, 0.28], 12: [0.45, 0.34], 16: [0.45, 0.05] }),
    bendLeftTooLittle: pose({ ...stand, 11: [0.55, 0.31], 12: [0.45, 0.29], 16: [0.45, 0.05] }), // ~11°
    bendRight: pose({ ...stand, 11: [0.55, 0.28], 12: [0.45, 0.34], 15: [0.55, 0.05] }),
    armsUp: pose({ ...stand, 13: [0.56, 0.12], 14: [0.44, 0.12], 15: [0.56, 0.02], 16: [0.44, 0.02] }),
    armsUpBent: pose({ ...stand, 13: [0.65, 0.2], 14: [0.35, 0.2], 15: [0.56, 0.02], 16: [0.44, 0.02] }),
    lunge: pose({ ...stand, 23: [0.5, 0.55], 25: [0.65, 0.6], 27: [0.65, 0.9], 24: [0.5, 0.55], 26: [0.4, 0.72], 28: [0.3, 0.9] }),
  };
  const ORDER = [P.fold, P.bendLeft, P.bendRight, P.armsUp, P.lunge];

  /** Feed frames 500 ms apart, continuing from `s`. */
  const feed = (s: ScanState, f: Point[], n: number) => {
    for (let i = 0; i < n; i++) s = step(s, f, (s.lastT ?? -500) + 500);
    return s;
  };
  /** Is pose `i` held in this frame, starting fresh at that pose? */
  const holds = (i: number, f: Point[]) => {
    const s = feed({ ...initialScan(STRETCH), poseIndex: i }, f, 3);
    return s.inPosition && s.holdMs === 1000;
  };

  it('names the five poses and starts at the first', () => {
    expect(STRETCH_POSES.map((p) => p.name)).toEqual(['Vorbeuge', 'Seitneigung links', 'Seitneigung rechts', 'Arme hoch', 'Ausfallschritt-Dehnung']);
    expect(initialScan(STRETCH)).toMatchObject({ poseIndex: 0, poseName: 'Vorbeuge', poseMs: 0 });
    expect(SCANNABLE[STRETCH].kind).toBe('hold');
    expect(STRETCH_POSE_MS).toBe(30_000);
  });

  it('says which muscles each pose stretches', () => {
    STRETCH_POSES.forEach((p) => expect(p.muscles.trim().length).toBeGreaterThan(0));
    // bending left stretches the right side of the trunk, and vice versa
    expect(STRETCH_POSES.find((p) => p.id === 'side-bend-left')!.muscles).toContain('rechte Seite');
    expect(STRETCH_POSES.find((p) => p.id === 'side-bend-right')!.muscles).toContain('linke Seite');
    ['stretch', 'mobility', 'hips', 'bandstretch'].forEach((id) => expect(STRETCH_FOCUS[id]?.length).toBeGreaterThan(0));
  });

  it('recognises each pose, and only that pose', () => {
    ORDER.forEach((frame, i) => {
      ORDER.forEach((_, j) => expect(holds(j, frame)).toBe(i === j));
      expect(holds(i, P.neutral)).toBe(false);
    });
  });

  it('rejects sloppy versions', () => {
    expect(holds(0, P.foldBentKnees)).toBe(false);
    expect(holds(1, P.bendLeftWrongWay)).toBe(false);
    expect(holds(1, P.bendLeftTooLittle)).toBe(false);
    expect(holds(2, P.bendLeftWrongWay)).toBe(false); // the right arm is up, not the left
    expect(holds(3, P.armsUpBent)).toBe(false);
  });

  it('needs the body clearly visible', () => {
    const hidden = pose({ ...stand, 15: [0.53, 0.8], 16: [0.47, 0.8] }, 0.2);
    const s = feed(initialScan(STRETCH), hidden, 10);
    expect(s).toMatchObject({ bodyVisible: false, inPosition: false, holdMs: 0 });
    expect(step(initialScan(STRETCH), undefined, 0).bodyVisible).toBe(false);
  });

  it('only counts time in the current pose and moves on after 30 s, in a loop', () => {
    let s = feed(initialScan(STRETCH), P.bendLeft, 20); // wrong pose: no time
    expect(s).toMatchObject({ holdMs: 0, poseIndex: 0, bodyVisible: true, inPosition: false });
    s = feed(s, P.fold, 30); // 15 s
    expect(s).toMatchObject({ poseIndex: 0, poseName: 'Vorbeuge', poseMs: 15_000 });
    s = feed(s, P.neutral, 10); // a break keeps the time so far
    expect(s.poseMs).toBe(15_000);
    s = feed(s, P.fold, 30); // 30 s reached
    expect(s).toMatchObject({ poseIndex: 1, poseName: 'Seitneigung links', poseMs: 0 });
    expect(scanAmount(s)).toBe(30);
    for (let i = 1; i < ORDER.length; i++) {
      s = feed(s, ORDER[i], 60);
      expect(s.poseIndex).toBe((i + 1) % ORDER.length);
    }
    expect(s).toMatchObject({ poseIndex: 0, poseName: 'Vorbeuge', poseMs: 0 });
    expect(scanAmount(s)).toBe(150); // total held seconds over all five poses
  });
});

// ---------- head-on view (phone in front of the head), missing body parts ----------

/**
 * Landmarks from 3D body points via a simple pinhole camera: `x` cm to the side, `h` cm above the
 * floor, `d` cm away from a phone whose lens is `cam` cm above the floor and looks straight ahead
 * (focal length = image height). Left-side points (11, 13, …) get +x, right-side points -x.
 */
type Body3D = Partial<Record<'nose' | 'shoulder' | 'elbow' | 'wrist' | 'hip' | 'knee' | 'ankle', readonly [x: number, h: number, d: number]>>;
function project(body: Body3D, cam: number, vis: Partial<Record<keyof Body3D, number>> = {}): Point[] {
  const idx = { nose: [0], shoulder: [11, 12], elbow: [13, 14], wrist: [15, 16], hip: [23, 24], knee: [25, 26], ankle: [27, 28] } as const;
  const lm: Point[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0 }));
  for (const [k, p] of Object.entries(body) as [keyof Body3D, readonly [number, number, number]][]) {
    const [x, h, d] = p;
    idx[k].forEach((i, n) => {
      const sx = n === 0 ? x : -x;
      lm[i] = { x: 0.5 + sx / d, y: 0.5 - (h - cam) / d, visibility: vis[k] ?? 1 };
    });
  }
  return lm;
}

describe('view detection', () => {
  it('tells side view from head-on', () => {
    expect(bodyView(pose({ ...plankBody, ...armsStraight }))).toBe('side');
    const front = project({ nose: [0, 25, 130], shoulder: [18, 30, 150], elbow: [15, 5, 150], hip: [13, 23, 200] }, 10);
    expect(bodyView(front)).toBe('front');
    // nose outside the shoulders: side
    expect(bodyView(project({ nose: [40, 25, 130], shoulder: [18, 30, 150] }, 10))).toBe('side');
    // standing facing the camera: the torso is long compared to the shoulders
    expect(bodyView(project({ shoulder: [18, 145, 250], hip: [13, 95, 250] }, 100))).toBe('side');
  });
});

describe('plank head-on', () => {
  // forearm plank, phone 10 cm above the floor in front of the head; feet hidden behind the body
  const hidden = { knee: 0.1, ankle: 0.1, hip: 0.4 };
  const plank = { nose: [0, 25, 130], shoulder: [18, 30, 150], elbow: [15, 5, 150], wrist: [8, 5, 120], hip: [13, 23, 200], knee: [10, 15, 245], ankle: [10, 10, 290] } as const;
  const kneePlank = { ...plank, hip: [13, 15, 198], knee: [10, 3, 240], ankle: [10, 10, 270] } as const;

  it('times a forearm plank without seeing the feet', () => {
    const f = project(plank, 10, hidden);
    const s = runEasy('plank', times(f, 21), false);
    expect(scanAmount(s)).toBe(2);
    expect(s).toMatchObject({ view: 'front', bodyVisible: true, inPosition: true });
    expect(s.missing).toBeUndefined();
  });

  it('also works with the phone higher up', () => {
    expect(scanAmount(runEasy('plank', times(project(plank, 50, hidden), 21), false))).toBe(2);
  });

  it('times a knee plank in easy mode', () => {
    const s = runEasy('plank', times(project(kneePlank, 10, hidden), 21), true);
    expect(scanAmount(s)).toBe(2);
    expect(s.view).toBe('front');
  });

  it('does not count standing or sitting facing the camera', () => {
    const standing = { nose: [0, 165, 250], shoulder: [18, 145, 250], elbow: [20, 115, 250], wrist: [20, 85, 250], hip: [13, 95, 250] } as const;
    const sitting = { nose: [0, 130, 245], shoulder: [18, 110, 250], elbow: [20, 85, 245], wrist: [15, 75, 215], hip: [13, 50, 260] } as const;
    for (const body of [standing, sitting]) {
      for (const cam of [10, 60, 100]) {
        for (const easy of [false, true]) {
          const s = runEasy('plank', times(project(body, cam), 21), easy);
          expect(scanAmount(s)).toBe(0);
        }
      }
    }
  });

  // Lying on the belly propped on the forearms (sphinx) used to be refused on the hips lying on the
  // floor. Head-on the hips hide behind the shoulders and MediaPipe guesses them, often low near the
  // floor, also in a good plank (see 'forearm plank head-on, arms only'), so they are no longer used
  // for that; the sphinx is only refused from the side.

  it('lists the hidden parts and asks neither for the hips nor the feet head-on', () => {
    const s = runEasy('plank', times(project(plank, 10, { ...hidden, hip: 0.1 }), 21), false);
    expect(s).toMatchObject({ bodyVisible: true, inPosition: true, view: 'front' });
    expect(s.missing).toBeUndefined();
    expect(scanAmount(s)).toBe(2);
    const noElbows = runEasy('plank', times(project(plank, 10, { ...hidden, elbow: 0.2 }), 5), false);
    expect(noElbows.missing).toEqual(['Ellbogen']);
  });

  it('keeps the side view as before and asks for the feet there', () => {
    const noFeet = pose({ ...plankBody, ...armsStraight, 27: [0.9, 0.55], 28: [0.9, 0.55] });
    noFeet[27] = { ...noFeet[27], visibility: 0.1 };
    noFeet[28] = { ...noFeet[28], visibility: 0.1 };
    const s = run('plank', times(noFeet, 5));
    expect(s).toMatchObject({ bodyVisible: false, view: 'side', missing: ['Füße'] });
  });
});

describe('push-ups head-on', () => {
  const cam = 10;
  const up = { nose: [0, 52, 130], shoulder: [18, 58, 150], elbow: [20, 30, 150], wrist: [22, 3, 150], hip: [13, 40, 198] } as const;
  const down = { nose: [0, 12, 125], shoulder: [18, 15, 145], elbow: [32, 18, 160], wrist: [22, 3, 150], hip: [13, 12, 195] } as const;
  const vis = { hip: 0.4 };

  it('counts full reps from the shoulder-to-hand distance', () => {
    const s = run('pushups', cycle(project(up, cam, vis), project(down, cam, vis), 2));
    expect(s.reps).toBe(2);
    expect(s.view).toBe('front');
    // the third one never came back up
    expect(run('pushups', [...cycle(project(up, cam, vis), project(down, cam, vis), 2), ...times(project(down, cam, vis), 4)]).reps).toBe(2);
  });

  it('counts knee push-ups', () => {
    const kneeUp = { ...up, hip: [13, 30, 198] } as const;
    const kneeDown = { ...down, hip: [13, 8, 195] } as const;
    expect(runEasy('pushups', cycle(project(kneeUp, cam, vis), project(kneeDown, cam, vis), 2), true).reps).toBe(2);
  });

  it('ignores jitter and half reps', () => {
    const half = { ...up, shoulder: [18, 42, 148], elbow: [26, 26, 152], nose: [0, 38, 128] } as const; // ~1.07 shoulder widths
    const jitter = Array.from({ length: 40 }, (_, i) => project({ ...up, shoulder: [18, 58 + (i % 2 ? 4 : -4), 150] }, cam, vis));
    expect(run('pushups', jitter).reps).toBe(0);
    expect(run('pushups', cycle(project(up, cam, vis), project(half, cam, vis), 3)).reps).toBe(0);
  });

  it('needs the hands on the floor', () => {
    const handsUp = { ...down, wrist: [10, 25, 130] } as const; // hands lifted above the elbows
    expect(run('pushups', cycle(project(up, cam, vis), project(handsUp, cam, vis), 2)).reps).toBe(0);
  });

  it('does not count arm bends while standing facing the camera', () => {
    const body = { nose: [0, 165, 250], shoulder: [18, 145, 250], hip: [13, 95, 250] } as const;
    const armsDown = project({ ...body, elbow: [20, 115, 250], wrist: [20, 85, 250] }, 100);
    const curled = project({ ...body, elbow: [20, 115, 250], wrist: [18, 140, 230] }, 100);
    const handsAtShoulders = project({ ...body, elbow: [30, 125, 250], wrist: [24, 138, 250] }, 100);
    expect(run('pushups', cycle(armsDown, curled, 3)).reps).toBe(0);
    expect(run('pushups', cycle(armsDown, handsAtShoulders, 3)).reps).toBe(0);
  });

  it('lists the hidden parts', () => {
    const s = run('pushups', times(project(up, cam, { hip: 0.4, wrist: 0.2 }), 3));
    expect(s).toMatchObject({ bodyVisible: false, view: 'front', missing: ['Handgelenke'] });
  });
});

describe('push-ups head-on without hips, smoothing and the curl guard', () => {
  const cam = 10;
  // hips hidden behind head and shoulders: not in the body, so project() reports them invisible
  const up = { nose: [0, 52, 130], shoulder: [18, 58, 150], elbow: [20, 30, 150], wrist: [22, 3, 150] } as const;
  const bent90 = { nose: [0, 28, 128], shoulder: [18, 30, 148], elbow: [30, 24, 156], wrist: [22, 3, 150] } as const; // elbows ~90°, depth ~0.75
  type B = Record<string, readonly [number, number, number]>;
  const lerp = (a: B, b: B, t: number): Body3D =>
    Object.fromEntries(Object.keys(a).map((k) => [k, a[k].map((v, i) => v + (b[k][i] - v) * t) as unknown as readonly [number, number, number]])) as Body3D;
  /** Smooth motion: `n` reps up → down → up, `steps` frames per half rep, rest at the top in between. */
  const motion = (a: B, b: B, n: number, steps = 8): Body3D[] => {
    const half = (from: B, to: B) => Array.from({ length: steps }, (_, i) => lerp(from, to, (i + 1) / steps));
    return [...Array<Body3D>(5).fill(a as Body3D), ...Array.from({ length: n }, () => [...half(a, b), ...half(b, a), ...Array<Body3D>(3).fill(a as Body3D)]).flat()];
  };
  const film2 = (bodies: Body3D[], v: Partial<Record<keyof Body3D, number>> = {}) => bodies.map((b) => project(b, cam, v));
  /** Deterministic pseudo-random numbers in [-1, 1). */
  const rng = (seed: number) => () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648) * 2 - 1;

  it('sees the head-on view from nose and elbows alone', () => {
    const f = project(up, cam);
    expect(f[23].visibility).toBe(0);
    expect(bodyView(f)).toBe('front');
  });

  it('counts push-ups with the hips hidden, also with a 90° bend only', () => {
    const s = run('pushups', film2(motion(up, bent90, 3)));
    expect(s).toMatchObject({ reps: 3, view: 'front', bodyVisible: true });
    expect(s.missing).toBeUndefined();
    const down = { nose: [0, 12, 125], shoulder: [18, 15, 145], elbow: [32, 18, 160], wrist: [22, 3, 150] } as const;
    expect(run('pushups', film2(motion(up, down, 4))).reps).toBe(4);
    // hips there but only weakly seen (guessed by MediaPipe, low visibility): the same
    expect(run('pushups', film2(motion({ ...up, hip: [13, 40, 198] }, { ...bent90, hip: [13, 22, 196] }, 2), { hip: 0.3 })).reps).toBe(2);
  });

  it('counts exactly with shaky landmarks and single-frame outliers', () => {
    for (const seed of [1, 7, 42]) {
      const r = rng(seed);
      const frames = film2(motion(up, bent90, 5)).map((f, i) => {
        const g = f.map((p) => ({ ...p, x: p.x + 0.006 * r(), y: p.y + 0.006 * r(), visibility: p.visibility && Math.max(0.45, p.visibility - 0.3 * Math.abs(r())) }));
        // every 7th frame one arm point or shoulder lands far off for a single frame
        if (i % 7 === 3) {
          const k = [11, 12, 15, 16][i % 4];
          g[k] = { ...g[k], x: g[k].x + 0.25 * r(), y: g[k].y + (i % 2 ? 0.3 : -0.3) };
        }
        return g;
      });
      expect(runRaw('pushups', frames).reps, `seed ${seed}`).toBe(5);
    }
  });

  it('does not count jitter or half reps at the top', () => {
    const r = rng(3);
    const shaky = Array.from({ length: 60 }, () => project(up, cam).map((p) => ({ ...p, y: p.y + 0.02 * r() })));
    expect(run('pushups', shaky).reps).toBe(0);
    const half = { nose: [0, 38, 128], shoulder: [18, 42, 148], elbow: [26, 26, 152], wrist: [22, 3, 150] } as const; // ~1.07 shoulder widths
    expect(run('pushups', film2(motion(up, half, 3))).reps).toBe(0);
  });

  it('does not count standing arm curls or presses with the hips hidden', () => {
    // standing facing the phone on the floor, 2.5 m away; hips out of the picture
    const body = { nose: [0, 165, 250], shoulder: [18, 145, 250] } as const;
    const hang = { ...body, elbow: [20, 115, 250], wrist: [20, 85, 250] } as const;
    const ends = [
      { ...body, elbow: [20, 115, 250], wrist: [20, 112, 225] }, // forearm forward, a bit below the elbow
      { ...body, elbow: [20, 115, 250], wrist: [20, 105, 228] }, // half curl
      { ...body, elbow: [20, 115, 250], wrist: [18, 140, 230] }, // full curl
      { ...body, elbow: [30, 125, 250], wrist: [24, 138, 250] }, // hands up to the shoulders
    ] as const;
    expect(bodyView(project(hang, cam))).toBe('front');
    for (const end of ends) {
      for (const c of [10, 40]) {
        const frames = motion(hang, end, 4).map((b) => project(b, c));
        expect(run('pushups', frames).reps).toBe(0);
        expect(run('pushups', cycle(project(hang, c), project(end, c), 4)).reps).toBe(0);
      }
    }
  });

  it('keeps counting with clearly visible hips, and refuses standing then', () => {
    const withHips = (b: B, h: number) => ({ ...b, hip: [13, h, 198] }) as Body3D;
    expect(run('pushups', film2([...motion(up, bent90, 2)].map((b, i) => withHips(b as B, 30 + (i % 3))), { hip: 1 })).reps).toBe(2);
    const body = { nose: [0, 165, 250], shoulder: [18, 145, 250], hip: [13, 95, 250] } as const;
    const curl = { ...body, elbow: [20, 115, 250], wrist: [20, 112, 225] } as const;
    expect(run('pushups', cycle(project({ ...body, elbow: [20, 115, 250], wrist: [20, 85, 250] }, cam), project(curl, cam), 3)).reps).toBe(0);
  });

  it('keeps the side view as before', () => {
    const upSide = pose({ ...plankBody, ...armsStraight });
    const downSide = pose({ ...plankBody, ...armsBent });
    const s = run('pushups', cycle(upSide, downSide, 3));
    expect(s).toMatchObject({ reps: 3, view: 'side' });
  });

  it('counts a 110° bend head-on, and a half rep only sets the "too shallow" hint', () => {
    const bent110 = { nose: [0, 35, 128], shoulder: [18, 37, 148], elbow: [28, 26, 154], wrist: [22, 3, 150] } as const; // depth ~0.96
    expect(run('pushups', film2(motion(up, bent110, 3))).reps).toBe(3);
    expect(run('pushups', film2(motion(up, bent110, 3))).shallowT).toBeUndefined();
    const half = { nose: [0, 38, 128], shoulder: [18, 42, 148], elbow: [26, 26, 152], wrist: [22, 3, 150] } as const; // ~1.07
    const s = run('pushups', film2(motion(up, half, 2)));
    expect(s.reps).toBe(0);
    expect(s.shallowT).toBeGreaterThan(0);
    // a tiny dip near the top is no rep and no hint either
    const tiny = { nose: [0, 48, 129], shoulder: [18, 53, 149], elbow: [22, 29, 151], wrist: [22, 3, 150] } as const;
    const t = run('pushups', film2(motion(up, tiny, 2)));
    expect(t.reps).toBe(0);
    expect(t.shallowT).toBeUndefined();
  });

  it('diamond push-ups head-on without hips: hands close together only', () => {
    const narrow = (b: B) => ({ ...b, wrist: [4, 3, 150] }) as B;
    expect(run('diamond', film2(motion(narrow(up), narrow(bent90), 2))).reps).toBe(2);
    expect(run('diamond', film2(motion(up, bent90, 2))).reps).toBe(0);
  });
});

describe('missing body parts', () => {
  it('names the hidden parts in German, head to feet', () => {
    const lm = pose({}, 1);
    lm[0] = { ...lm[0], visibility: 0.2 };
    lm[24] = { ...lm[24], visibility: 0.2 };
    lm[27] = { ...lm[27], visibility: 0 };
    expect(missingParts(lm, [27, 24, 11, 0])).toEqual(['Kopf', 'Hüfte', 'Füße']);
    expect(missingParts(lm, [11, 13, 15, 25])).toEqual([]);
  });

  it('is set for every exercise while the body is not visible, and cleared once it is', () => {
    for (const id of [...Object.keys(SCANNABLE), PRESENCE]) {
      const s = step(initialScan(id), undefined, 0);
      expect(s.bodyVisible, id).toBe(false);
      expect(s.missing?.length, id).toBeGreaterThan(0);
    }
    // squats: the shoulders too, as a rep needs them to come down with the hips
    expect(step(initialScan('squats'), undefined, 0).missing).toEqual(['Schultern', 'Hüfte', 'Knie', 'Füße']);
    expect(step(initialScan('wallsit'), undefined, 0).missing).toEqual(['Schultern', 'Hüfte', 'Knie', 'Füße']);
    expect(step(initialScan(PRESENCE), undefined, 0).missing).toEqual(['Schultern', 'Hüfte']);
    expect(step(initialScan(STRETCH), undefined, 0).missing).toEqual(['Handgelenke', 'Hüfte', 'Knie', 'Füße']);
    // push-ups and planks: before any view is known only the shoulders are asked for (head-on
    // neither hips nor feet are needed)
    expect(step(initialScan('pushups'), undefined, 0).missing).toEqual(['Schultern']);
    expect(step(initialScan('plank'), undefined, 0).missing).toEqual(['Schultern']);
    let s = step(initialScan('squats'), undefined, 0);
    s = step(s, pose(both({ hip: [0.5, 0.5], knee: [0.5, 0.7], ankle: [0.5, 0.9] })), 100);
    expect(s.bodyVisible).toBe(true);
    expect(s.missing).toBeUndefined();
  });
});

describe('setup texts', () => {
  it('allow the phone beside or in front of the head for push-ups and planks', async () => {
    const { scanSpec } = await import('./pose');
    for (const id of ['pushups', 'plank']) {
      for (const easy of [false, true]) expect(scanSpec(id, easy)?.setup).toContain('seitlich oder vor deinen Kopf');
    }
  });
});

// ---------- every exercise from the side and from the front ----------

/**
 * A small 3D scene: body points in cm, `[lat, fwd, h]` = to the person's left, forward (where the
 * person faces), height above the floor; pairs are [left, right]. `shoot` takes a picture with a
 * pinhole camera (focal length = image height) at `h` cm height, `dist` cm from the body's origin,
 * at `yaw` degrees around the person: 0 = in front (the person faces the phone), 90 = at the
 * person's left, -90 = at the right. All landmarks are visible unless `vis` says otherwise.
 */
type V3 = readonly [lat: number, fwd: number, h: number];
type Part = 'nose' | 'shoulder' | 'elbow' | 'wrist' | 'hip' | 'knee' | 'ankle';
type Skel = Record<Part, readonly [V3, V3]>;
interface Cam { yaw: number; h: number; dist: number; vis?: Partial<Record<Part, number>> }
const PARTS = { nose: [0, 0], shoulder: [11, 12], elbow: [13, 14], wrist: [15, 16], hip: [23, 24], knee: [25, 26], ankle: [27, 28] } as const;
function shoot(sk: Skel, c: Cam): Point[] {
  const lm: Point[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0 }));
  const [sin, cos] = [Math.sin((c.yaw * Math.PI) / 180), Math.cos((c.yaw * Math.PI) / 180)];
  for (const part of Object.keys(PARTS) as Part[]) {
    PARTS[part].forEach((i, n) => {
      const [lat, fwd, h] = sk[part][n];
      const d = c.dist - (lat * sin + fwd * cos);
      lm[i] = { x: 0.5 + (lat * cos - fwd * sin) / d, y: 0.5 - (h - c.h) / d, visibility: c.vis?.[part] ?? 1 };
    });
  }
  return lm;
}
const sym = (lat: number, fwd: number, h: number): readonly [V3, V3] => [[lat, fwd, h], [-lat, fwd, h]];
const rad = (deg: number) => (deg * Math.PI) / 180;
/** Head, shoulders and hanging arms on top of a hip midpoint, leaning forward by `lean` degrees. */
function upper([, f, h]: V3, lean: number) {
  const [sf, sh] = [f + 50 * Math.sin(rad(lean)), h + 50 * Math.cos(rad(lean))];
  const nose: V3 = [0, sf + 10 * Math.cos(rad(lean)) + 18 * Math.sin(rad(lean)), sh + 18 * Math.cos(rad(lean)) - 10 * Math.sin(rad(lean))];
  return { nose: [nose, nose] as const, shoulder: sym(18, sf, sh), elbow: sym(20, sf, sh - 30), wrist: sym(20, sf + 3, sh - 57) };
}
const STAND: Skel = { ...upper([0, 0, 95], 0), hip: sym(12, 0, 95), knee: sym(12, 2, 51), ankle: sym(12, 0, 8) };
/** Shoulders and arms `k` times as wide (other body proportions). */
const widen = (sk: Skel, k: number): Skel => {
  const w = (p: readonly [V3, V3]) => p.map(([a, b, c]) => [a * k, b, c] as V3) as unknown as readonly [V3, V3];
  return { ...sk, shoulder: w(sk.shoulder), elbow: w(sk.elbow), wrist: w(sk.wrist) };
};
/** Squat: t = 0 standing … 1 deep (thigh 100° from upright, knee angle ≈ 180° − 135° t), arms forward. */
function squat(t: number): Skel {
  const [th, ph] = [rad(100 * t), rad(35 * t)];
  const knee: V3 = [12 + 4 * t, 42 * Math.sin(ph), 8 + 42 * Math.cos(ph)];
  const hip: V3 = [12, knee[1] - 44 * Math.sin(th), knee[2] + 44 * Math.cos(th)];
  const u = upper([0, hip[1], hip[2]], 45 * t);
  const [, sf, sh] = u.shoulder[0];
  const arms = t > 0.05 ? { elbow: sym(18, sf + 30, sh - 3), wrist: sym(17, sf + 57, sh - 5) } : {};
  return { ...u, ...arms, hip: sym(12, hip[1], hip[2]), knee: sym(knee[0], knee[1], knee[2]), ankle: sym(12, 0, 8) };
}
/** Wall sit with this knee angle: shins upright, thighs back toward the wall, torso upright. */
function wallsit(kneeDeg: number): Skel {
  const th = rad(180 - kneeDeg);
  const hip: V3 = [12, -44 * Math.sin(th), 50 + 44 * Math.cos(th)];
  return { ...upper([0, hip[1], hip[2]], 0), hip: sym(12, hip[1], hip[2]), knee: sym(12, 0, 50), ankle: sym(12, 0, 8) };
}
/** Knee of a two-link leg (thigh 44, shin 42) between hip and ankle, bending forward. */
function kneeBetween(hip: V3, ankle: V3): V3 {
  const [dx, dz] = [ankle[1] - hip[1], ankle[2] - hip[2]];
  const d = Math.min(Math.hypot(dx, dz), 85.99);
  const a = (44 * 44 - 42 * 42 + d * d) / (2 * d);
  const off = Math.sqrt(Math.max(0, 44 * 44 - a * a));
  const [ux, uz] = [dx / Math.hypot(dx, dz), dz / Math.hypot(dx, dz)];
  const [px, pz] = -uz >= 0 ? [-uz, ux] : [uz, -ux];
  return [hip[0], hip[1] + a * ux + off * px, hip[2] + a * uz + off * pz];
}
/** Lunge, left leg forward: t = 0 standing tall in the split stance … 1 rear knee near the floor. */
function lunge(t: number, stride = 90): Skel {
  const [la, ra]: V3[] = [[12, stride / 2, 8], [-12, -stride / 2, 8]];
  const top = 6 + Math.sqrt(86 * 86 - (stride / 2) ** 2);
  const hipH = top - t * (top - 52);
  const [lh, rh]: V3[] = [[12, -5, hipH], [-12, -5, hipH]];
  return { ...upper([0, -5, hipH], 0), hip: [lh, rh], knee: [kneeBetween(lh, la), kneeBetween(rh, ra)], ankle: [la, ra] };
}
/** Walking step: one foot `lift` cm up and forward, its knee bent. */
const step3d = (lift: number): Skel => ({ ...STAND, knee: [[12, 2, 51], [-12, 12 + lift / 2, 52 + lift / 2]], ankle: [[12, 0, 8], [-12, 10, 8 + lift]] });
/** Biceps curl: forearm raised `deg` from hanging (140 = curled), on both arms or one. */
function curl(deg: number, which: 'both' | 'left' | 'right' = 'both'): Skel {
  const wrist = (lat: number, on: boolean): V3 => [lat, 3 + 27 * Math.sin(rad(on ? deg : 0)), 115 - 27 * Math.cos(rad(on ? deg : 0))];
  return { ...STAND, wrist: [wrist(20, which !== 'right'), wrist(-20, which !== 'left')] };
}
/** Pull-up on a bar at 230 cm, hands at ±grip: t = 0 hanging, 1 chin over the bar. Elbows bend sideways (wide) or forward (narrow). */
function pullup(t: number, grip = 35): Skel {
  const sh0 = 230 - Math.sqrt(57 * 57 - (grip - 18) ** 2);
  const sh = sh0 + t * (222 - sh0);
  // elbow off the shoulder–hand line (upper arm 30, forearm 27): sideways for a wide grip, forward for a narrow one
  const reach = Math.hypot(grip - 18, 230 - sh);
  const along = (30 * 30 - 27 * 27 + reach * reach) / (2 * reach);
  const out = Math.sqrt(Math.max(0, 30 * 30 - along * along));
  const [mx, mz] = [18 + ((grip - 18) * along) / reach, sh + ((230 - sh) * along) / reach];
  const elbow: V3 = grip > 25 ? [mx + out, 3, mz - out * 0.3] : [mx, 3 + out, mz - out * 0.3];
  return { nose: sym(0, 10, sh + 18), shoulder: sym(18, 0, sh), elbow: sym(...elbow), wrist: sym(grip, 0, 230), hip: sym(12, 0, sh - 50), knee: sym(12, 5, sh - 94), ankle: sym(12, 0, sh - 136) };
}
/** Overhead press: start (hands just below the shoulders), top (arms straight up), half (hands at the forehead). */
const press = (p: 'start' | 'top' | 'half'): Skel => ({
  ...STAND,
  elbow: p === 'start' ? sym(32, 6, 118) : p === 'top' ? sym(22, 0, 175) : sym(36, 4, 145),
  wrist: p === 'start' ? sym(27, 10, 138) : p === 'top' ? sym(22, 0, 202) : sym(26, 6, 165),
});
/** Kettlebell swing: bottom (hinged, bell between the legs), top (arms forward at shoulder height), half (45° lower). */
function swing(p: 'bottom' | 'top' | 'half'): Skel {
  if (p === 'bottom') return { ...upper([0, -20, 85], 55), elbow: sym(8, 12, 80), wrist: sym(4, -12, 60), hip: sym(12, -20, 85), knee: sym(13, 8, 48), ankle: sym(16, 0, 8) };
  const r = rad(p === 'top' ? 0 : 45);
  return { ...STAND, ankle: sym(16, 0, 8), elbow: sym(10, 30 * Math.cos(r), 145 - 30 * Math.sin(r)), wrist: sym(5, 57 * Math.cos(r), 145 - 57 * Math.sin(r)) };
}
/** Push-up position, head toward +fwd; `drive` pulls one knee toward the chest (mountain climbers). */
function prone(drive: 'none' | 'left' | 'right' = 'none'): Skel {
  const leg = (lat: number, on: boolean) => (on ? { knee: [lat, -15, 30] as V3, ankle: [lat, -50, 15] as V3 } : { knee: [lat, -94, 28] as V3, ankle: [lat, -136, 10] as V3 });
  const [l, r] = [leg(12, drive === 'left'), leg(-12, drive === 'right')];
  return { nose: sym(0, 15, 52), shoulder: sym(18, 0, 55), elbow: sym(20, 0, 28), wrist: sym(18, 0, 3), hip: sym(12, -50, 45), knee: [l.knee, r.knee], ankle: [l.ankle, r.ankle] };
}
/** Bottom of a burpee before the kick back: deep squat, hands on the floor in front. */
const crouch = (): Skel => ({ ...squat(0.95), elbow: sym(20, 40, 35), wrist: sym(18, 45, 3) });
/** Bent over with straight legs, hands near the feet. */
const toeTouch = (): Skel => ({ ...STAND, ...upper([0, -18, 95], 100), elbow: sym(20, 30, 60), wrist: sym(14, 15, 30), hip: sym(12, -18, 95) });
/** Sit-up lying on the back, head toward +fwd: t = 0 lying, 1 sitting up. */
function situp(t: number): Skel {
  const a = rad(80 * t);
  const [sf, sh] = [50 * Math.cos(a), 12 + 50 * Math.sin(a)];
  return {
    nose: sym(0, sf + 18 * Math.cos(a) - 6 * Math.sin(a), sh + 18 * Math.sin(a) + 6 * Math.cos(a)), shoulder: sym(18, sf, sh), elbow: sym(18, sf - 15, sh + 15),
    wrist: sym(10, sf + 5, sh + 22), hip: sym(12, 0, 12), knee: sym(12, -32, 45), ankle: sym(12, -60, 8),
  };
}
/** Band row standing: arms forward, or elbows back with the hands at the belly. */
const row = (p: 'ext' | 'pull'): Skel => (p === 'ext' ? { ...STAND, elbow: sym(19, 28, 133), wrist: sym(17, 55, 125) } : { ...STAND, elbow: sym(22, -22, 115), wrist: sym(18, 4, 110) });
/** Jumping jack, open: arms over the head, feet wide. */
const jackOpen: Skel = { ...STAND, elbow: sym(40, 0, 170), wrist: sym(50, 0, 195), knee: sym(25, 0, 51), ankle: sym(38, 0, 8) };
const armsUp: Skel = { ...STAND, elbow: sym(16, 0, 175), wrist: sym(14, 0, 202) };
/** Lunge stretch: left knee bent about 90° in front, right leg straight back. */
function lungeStretch(): Skel {
  const back = -Math.sqrt(86 * 86 - 52 * 52);
  return { ...upper([0, 0, 60], 0), hip: sym(12, 0, 60), knee: [[12, 50, 50], [-12, back * 0.51, 60 - 52 * 0.51]], ankle: [[12, 50, 8], [-12, back, 8]] };
}

const FRONT = [0, 20];
const SIDE = [90, -90];
/** Phone on the floor, at hip height, at chest height; far enough to see the whole body. */
const CAMS = [{ h: 10, dist: 320 }, { h: 80, dist: 260 }, { h: 130, dist: 320 }];
/** Frames at 100 ms: `rest` for 4 frames, then `reps` times a smooth move to `f(1)` and back (about 2.5 s each). */
function reps(f: (t: number) => Skel, n: number): Skel[] {
  const there = Array.from({ length: 9 }, (_, i) => f(i / 8));
  return [...times3(f(0), 4), ...Array.from({ length: n }, () => [...there, f(1), f(1), ...there.slice(0, -1).reverse(), f(0), f(0)]).flat()];
}
const times3 = (sk: Skel, n: number) => Array<Skel>(n).fill(sk);
const alternate = (a: Skel, b: Skel, n: number) => [...times3(a, 5), ...Array.from({ length: n }, () => [...times3(b, 5), ...times3(a, 5)]).flat()];
/** Run an exercise on the frames, as seen from each yaw and camera; returns the final states. */
function film(exercise: string, frames: Skel[], yaws: number[], easy = false, cams: Omit<Cam, 'yaw'>[] = CAMS) {
  return yaws.flatMap((yaw) =>
    cams.map((cam) => {
      const s = play(exercise, frames.map((f) => shoot(f, { yaw, ...cam })), 100, easy);
      return { s, at: `${exercise} yaw ${yaw}, phone ${cam.h} cm` };
    }),
  );
}
const expectReps = (runs: ReturnType<typeof film>, n: number) => runs.forEach(({ s, at }) => expect(s.reps, at).toBe(n));
const expectView = (runs: ReturnType<typeof film>, view: 'front' | 'side') => runs.forEach(({ s, at }) => expect(s.view, at).toBe(view));
/** A standing person waving the arms, walking on the spot and stepping: must never count. */
const fidgeting = [...alternate(STAND, armsUp, 2), ...alternate(STAND, step3d(15), 2), ...alternate(STAND, step3d(30), 2), ...alternate(STAND, curl(90), 2), ...alternate(STAND, jackOpen, 2)];

describe('camera view (facing)', () => {
  it('tells front from side for upright and lying bodies', () => {
    for (const cam of CAMS) {
      for (const yaw of [0, 20, 35]) expect(facing(shoot(STAND, { yaw, ...cam })), `yaw ${yaw}`).toBe('front');
      for (const yaw of [75, 90, -90]) expect(facing(shoot(STAND, { yaw, ...cam })), `yaw ${yaw}`).toBe('side');
      expect(facing(shoot(STAND, { yaw: 55, ...cam }))).toBeUndefined(); // oblique
      // lying: head toward the phone is front, from the side is side; slightly turned is not "front" yet
      expect(facing(shoot(prone(), { yaw: 0, ...cam }), 1, true)).toBe('front');
      expect(facing(shoot(prone(), { yaw: 90, ...cam }), 1, true)).toBe('side');
      expect(facing(shoot(prone(), { yaw: 40, ...cam }), 1, true)).toBeUndefined();
      expect(facing(shoot(situp(0), { yaw: 180, ...cam }), 1, true)).toBe('front'); // phone at the feet
    }
    expect(facing(shoot(STAND, { yaw: 0, ...CAMS[1], vis: { hip: 0.1 } }))).toBeUndefined();
    expect(facing([])).toBeUndefined();
  });
});

describe('needed views and setup texts', () => {
  it('declares a view for every exercise', () => {
    for (const id of Object.keys(SCANNABLE)) expect(['side', 'front', 'any'], id).toContain(viewNeed(id));
    expect(['situps', 'rows', 'mountain'].map((id) => viewNeed(id))).toEqual(['side', 'side', 'side']);
    expect(viewNeed('jacks')).toBe('front');
    expect(viewNeed('pullups')).toBe('any');
    expect(viewNeed('pullups', true)).toBe('side'); // Australian pull-ups
    expect(scanSpec('pullups', true)?.view).toBe('side');
    expect(viewNeed(PRESENCE)).toBe('any');
    expect(viewNeed('unknown')).toBe('any');
  });

  it('tells where to put the phone, with a distance, and says when only one view works', () => {
    for (const id of [...Object.keys(SCANNABLE), PRESENCE]) {
      for (const easy of [false, true]) {
        const spec = scanSpec(id, easy)!;
        expect(spec.setup, id).toMatch(/\d(,\d)?(–\d(,\d)?)? m (entfernt|vor dich)/);
        if (spec.view === 'side') expect(spec.setup, id).toMatch(/Nur von der Seite/);
        if (spec.view === 'front') expect(spec.setup, id).toMatch(/Nur von vorne/);
        if (spec.view === 'any' && id !== STRETCH && id !== PRESENCE) expect(spec.setup, id).toMatch(/seitlich oder vor|vor dich oder seitlich/);
      }
    }
  });
});

describe('squats and lunges from the front (hip drop)', () => {
  it('count squats head-on and turned up to 40°, with the phone low or at chest height', () => {
    const runs = film('squats', reps(squat, 3), [0, 20, 40]);
    expectReps(runs, 3);
    expectView(runs, 'front');
  });

  it('still count from the side on the knee angle', () => {
    const runs = film('squats', reps(squat, 3), [60, ...SIDE]);
    expectReps(runs, 3);
    expectView(runs.slice(CAMS.length), 'side');
  });

  it('count half squats only in easy mode (phone not above the hips)', () => {
    const half = (t: number) => squat(0.55 * t);
    expectReps(film('squats', reps(half, 2), FRONT, false), 0);
    expectReps(film('squats', reps(half, 2), FRONT, true, CAMS.slice(0, 2)), 2);
  });

  it('learn the player’s own proportions: broad and narrow shoulders', () => {
    for (const k of [0.85, 1.2]) {
      expectReps(film('squats', reps((t) => widen(squat(t), k), 3), FRONT), 3);
      expectReps(film('squats', fidgeting.map((f) => widen(f, k)), FRONT), 0);
    }
  });

  it('ignore standing still, walking on the spot, waving and bending over', () => {
    for (const id of ['squats', 'lunges']) {
      expectReps(film(id, fidgeting, FRONT), 0);
      expectReps(film(id, fidgeting, FRONT, true), 0);
      expectReps(film(id, alternate(STAND, toeTouch(), 3), FRONT), 0);
    }
    // jitter while standing
    const jitter = Array.from({ length: 60 }, (_, i) => ({ ...STAND, hip: sym(12, 0, 95 + (i % 2 ? 3 : -3)) }));
    expectReps(film('squats', jitter, FRONT), 0);
  });

  it('count lunges head-on, also when standing up in the split stance', () => {
    expectReps(film('lunges', alternate(STAND, lunge(1), 3), [...FRONT, 40]), 3);
    const runs = film('lunges', reps(lunge, 3), FRONT);
    expectReps(runs, 3);
    expectView(runs, 'front');
    expectReps(film('lunges', alternate(STAND, lunge(1), 3), SIDE), 3); // side view as before
  });

  it('list the parts needed head-on', () => {
    const s = film('squats', times3(STAND, 3), [0], false, [{ ...CAMS[1], vis: { ankle: 0.2 } }])[0].s;
    expect(s).toMatchObject({ bodyVisible: false, view: 'front', missing: ['Füße'] });
  });
});

describe('wall sit from the front', () => {
  const hold = (k: number, yaws: number[], easy = false, cams = CAMS) => film('wallsit', times3(wallsit(k), 21), yaws, easy, cams).map(({ s, at }) => ({ amount: scanAmount(s), s, at }));
  it('times thighs about level, head-on and from the side', () => {
    for (const { amount, s, at } of hold(95, [0, 20, 40])) {
      expect(amount, at).toBe(2);
      expect(s.view, at).toBe('front');
    }
    for (const { amount, at } of hold(95, SIDE)) expect(amount, at).toBe(2);
  });
  it('rejects standing and a high sit, accepts the high sit in easy mode', () => {
    for (const easy of [false, true]) for (const { amount, at } of hold(180, FRONT, easy)) expect(amount, at).toBe(0);
    for (const { amount, at } of hold(135, FRONT)) expect(amount, at).toBe(0);
    for (const { amount, at } of hold(120, FRONT, true)) expect(amount, at).toBe(2);
    for (const { amount, at } of hold(130, FRONT, true, CAMS.slice(0, 2))) expect(amount, at).toBe(2);
    for (const { amount, at } of film('wallsit', fidgeting, FRONT).map(({ s, at }) => ({ amount: scanAmount(s), at }))) expect(amount, at).toBe(0);
  });
});

describe('curls from the front', () => {
  it('count curls head-on and from the side', () => {
    const front = film('curls', reps((t) => curl(140 * t), 3), [0, 20, 40], false, CAMS.slice(0, 2));
    expectReps(front, 3);
    expectView(front, 'front');
    expectReps(film('curls', reps((t) => curl(140 * t), 3), SIDE), 3);
  });
  it('count one arm when alternating, both arms at once as one rep', () => {
    const alt = [...alternate(curl(0), curl(140, 'left'), 1), ...alternate(curl(0), curl(140, 'right'), 1), ...alternate(curl(0), curl(140, 'left'), 1)];
    expectReps(film('curls', alt, FRONT), 2);
    expectReps(film('curls', alternate(curl(0), curl(140), 2), FRONT), 2);
  });
  it('ignore half curls, presses and waving', () => {
    expectReps(film('curls', alternate(curl(0), curl(90), 3), FRONT), 0);
    expectReps(film('curls', alternate(press('start'), press('top'), 3), [...FRONT, ...SIDE]), 0);
    expectReps(film('curls', [...alternate(STAND, armsUp, 2), ...alternate(STAND, jackOpen, 2)], [...FRONT, ...SIDE]), 0);
  });
});

describe('pull-ups from the front and the side', () => {
  it('count chin over the bar, wide grip and chin-ups, from both views', () => {
    for (const grip of [35, 16]) expectReps(film('pullups', reps((t) => pullup(t, grip), 3), [...FRONT, 40, ...SIDE]), 3);
  });
  it('ignore half pull-ups and arm movements while standing', () => {
    expectReps(film('pullups', reps((t) => pullup(0.6 * t), 3), [...FRONT, ...SIDE]), 0);
    expectReps(film('pullups', [...alternate(armsUp, curl(150), 3), ...alternate(armsUp, press('half'), 3), ...fidgeting], [...FRONT, ...SIDE]), 0);
  });
});

describe('press and swings work from both views', () => {
  it('count presses, not presses to the forehead (also with a low phone from the side)', () => {
    expectReps(film('press', alternate(press('start'), press('top'), 3), [...FRONT, 40, ...SIDE]), 3);
    expectReps(film('press', alternate(press('start'), press('half'), 3), [...FRONT, 40, ...SIDE]), 0);
  });
  it('count swings to shoulder height, not half swings', () => {
    expectReps(film('swings', alternate(swing('bottom'), swing('top'), 3), [...FRONT, 40, ...SIDE]), 3);
    expectReps(film('swings', alternate(swing('bottom'), swing('half'), 3), [...FRONT, ...SIDE]), 0);
  });
});

describe('burpees from the front', () => {
  const burpee = [...times3(STAND, 4), ...Array.from({ length: 3 }, () => [...times3(crouch(), 3), ...times3(prone(), 4), ...times3(crouch(), 3), ...times3(STAND, 4)]).flat()];
  it('count head-on and from the side', () => {
    const front = film('burpees', burpee, [0, 20, 40]);
    expectReps(front, 3);
    expectView(front, 'front');
    expectReps(film('burpees', burpee, SIDE), 3);
  });
  it('ignore bending over with straight legs, crouching and squatting, in both views', () => {
    for (const low of [toeTouch(), crouch(), squat(1)]) expectReps(film('burpees', alternate(STAND, low, 3), [...FRONT, ...SIDE]), 0);
    expectReps(film('burpees', fidgeting, [...FRONT, ...SIDE]), 0);
  });
});

describe('wrong view', () => {
  it('asks to face the camera for jumping jacks seen from the side', () => {
    for (const { s, at } of film('jacks', alternate(STAND, jackOpen, 3), SIDE)) {
      expect(s, at).toMatchObject({ reps: 0, bodyVisible: true, view: 'side', wrongView: 'front' });
      expect(s.missing, at).toBeUndefined();
    }
    for (const { s, at } of film('jacks', alternate(STAND, jackOpen, 3), [0, 20, 40])) {
      expect(s.reps, at).toBe(3);
      expect(s.wrongView, at).toBeUndefined();
    }
  });

  it('asks to turn sideways for sit-ups, rows, mountain climbers and Australian pull-ups seen head-on', () => {
    const cases: [string, Skel[], boolean, number[]][] = [
      ['situps', alternate(situp(0), situp(1), 3), false, [0, 180]],
      ['rows', alternate(row('ext'), row('pull'), 3), false, [0, 20, 40]],
      ['mountain', alternate(prone('left'), prone('right'), 3), false, [0]],
      ['pullups', alternate(prone(), prone(), 3), true, [0]],
    ];
    for (const [id, frames, easy, yaws] of cases) {
      for (const { s, at } of film(id, frames, yaws, easy)) expect(s, at).toMatchObject({ reps: 0, bodyVisible: true, view: 'front', wrongView: 'side' });
    }
    // from the side they count, and no hint is shown
    for (const [id, frames, n] of [['situps', alternate(situp(0), situp(1), 3), 3], ['rows', alternate(row('ext'), row('pull'), 3), 3], ['mountain', alternate(prone('left'), prone('right'), 3), 6]] as const) {
      for (const { s, at } of film(id, [...frames], SIDE, false, CAMS.slice(1))) {
        expect(s.reps, at).toBe(n);
        expect(s.wrongView, at).toBeUndefined();
      }
    }
  });

  it('is cleared as soon as the view is right, and the count goes on', () => {
    const cam = { yaw: 90, ...CAMS[1] };
    let s = initialScan('jacks');
    s = step(s, shoot(STAND, cam), 0);
    expect(s.wrongView).toBe('front');
    let t = 100;
    for (const f of alternate(STAND, jackOpen, 2)) s = step(s, shoot(f, { ...cam, yaw: 0 }), (t += 100));
    expect(s).toMatchObject({ reps: 2, view: 'front' });
    expect(s.wrongView).toBeUndefined();
  });

  it('tells which way to turn in the stretch routine', () => {
    const at = (poseIndex: number, sk: Skel, yaw: number) => step({ ...initialScan(STRETCH), poseIndex }, shoot(sk, { yaw, ...CAMS[1] }), 0);
    // lunge stretch (index 4) head-on: not held, turn sideways; from the side or at an angle: held
    expect(at(4, lungeStretch(), 0)).toMatchObject({ inPosition: false, wrongView: 'side' });
    expect(at(4, lungeStretch(), 90)).toMatchObject({ inPosition: true });
    expect(at(4, lungeStretch(), 90).wrongView).toBeUndefined();
    expect(at(4, lungeStretch(), 45).inPosition).toBe(true);
    // side bend from the side: face the camera; arms up from the side is no side bend
    expect(at(1, armsUp, 90)).toMatchObject({ inPosition: false, wrongView: 'front' });
    expect(at(2, armsUp, -90)).toMatchObject({ inPosition: false, wrongView: 'front' });
    expect(at(2, armsUp, 35).inPosition).toBe(false);
    // forward fold and arms up work from every side
    for (const yaw of [0, 45, 90]) {
      expect(at(0, toeTouch(), yaw).inPosition, `fold ${yaw}`).toBe(true);
      expect(at(3, armsUp, yaw).inPosition, `arms up ${yaw}`).toBe(true);
    }
  });
});

describe('view and missing parts are reported for every exercise', () => {
  it('sets the view whenever the body is seen, and clears missing', () => {
    for (const id of Object.keys(SCANNABLE)) {
      for (const yaw of [0, 90]) {
        const s = step(initialScan(id), shoot(STAND, { yaw, ...CAMS[1] }), 0);
        expect(s.view, `${id} ${yaw}`).toBeDefined();
        if (s.bodyVisible) expect(s.missing, id).toBeUndefined();
      }
    }
  });
});

// ---------- calisthenics exercises ----------

/** Like `both`, plus ears, heels and toes (side view: both sides on the same point). */
const both2 = (pts: Record<string, readonly [number, number]>) => {
  const idx: Record<string, [number, number]> = { ear: [7, 8], heel: [29, 30], toe: [31, 32] };
  const rest: Record<string, readonly [number, number]> = {};
  const out: Record<number, readonly [number, number]> = {};
  for (const [k, p] of Object.entries(pts)) {
    if (idx[k]) for (const i of idx[k]) out[i] = p;
    else rest[k] = p;
  }
  return { ...both(rest), ...out };
};
const P2 = (pts: Record<string, readonly [number, number]>) => pose(both2(pts));
const holdSec = (id: string, f: Point[], easy = false) => scanAmount(runEasy(id, times(f, 21), easy));

describe('calisthenics: every new exercise is scannable with a spec', () => {
  const ids = ['dips', 'pike', 'diamond', 'bridge', 'legraises', 'hollow', 'sideplank', 'superman', 'splitsquat', 'pistol', 'jumpsquats', 'handstand', 'chinups', 'kneeraises', 'lsit', 'calves'];
  it('has setup, cue, kind and view (normal and easy)', () => {
    for (const id of ids) {
      expect(SCANNABLE[id], id).toBeDefined();
      for (const easy of [false, true]) {
        const spec = scanSpec(id, easy)!;
        expect(spec.cue.length, id).toBeGreaterThan(10);
        expect(['reps', 'hold'], id).toContain(spec.kind);
      }
      expect(SCANNABLE[id].easyCue, id).toBeDefined();
    }
    const holds = ids.filter((id) => SCANNABLE[id].kind === 'hold').sort();
    expect(holds).toEqual(['handstand', 'hollow', 'lsit', 'sideplank', 'superman']);
    expect(viewNeed('sideplank')).toBe('front');
    expect(viewNeed('pistol')).toBe('any');
    expect(viewNeed('chinups', true)).toBe('side');
  });
});

describe('dips', () => {
  const top = P2({ shoulder: [0.5, 0.3], hip: [0.5, 0.6], elbow: [0.5, 0.42], wrist: [0.5, 0.55] });
  const bottom = P2({ shoulder: [0.6, 0.4], hip: [0.6, 0.7], elbow: [0.48, 0.41], wrist: [0.5, 0.55] }); // ~87°, hands still on the bars
  const half = P2({ shoulder: [0.5, 0.36], hip: [0.5, 0.66], elbow: [0.42, 0.44], wrist: [0.48, 0.52] }); // ~98°
  it('counts full dips, half dips only in easy mode', () => {
    expect(runEasy('dips', cycle(top, bottom, 3), false).reps).toBe(3);
    expect(runEasy('dips', cycle(top, half, 2, 5), false).reps).toBe(0);
    expect(runEasy('dips', cycle(top, half, 2, 5), true).reps).toBe(2);
  });
  it('ignores curls (hands above the elbows) and push-ups (torso flat)', () => {
    const body = { shoulder: [0.5, 0.3], hip: [0.5, 0.6], elbow: [0.5, 0.45] } as const;
    expect(run('dips', cycle(P2({ ...body, wrist: [0.5, 0.6] }), P2({ ...body, wrist: [0.45, 0.33] }), 2)).reps).toBe(0);
    expect(run('dips', cycle(pose({ ...plankBody, ...armsStraight }), pose({ ...plankBody, ...armsBent }), 2)).reps).toBe(0);
  });
  it('ignores bending the arms while standing (the shoulders stay, the hands move)', () => {
    // triceps kickback: the upper arm goes back, the forearm hangs down, the body does not sink
    const kick = P2({ shoulder: [0.5, 0.3], hip: [0.5, 0.6], elbow: [0.38, 0.32], wrist: [0.39, 0.45] });
    for (const easy of [false, true]) expect(runEasy('dips', cycle(top, kick, 3), easy).reps).toBe(0);
  });
});

describe('pike push-ups', () => {
  const pike = { hip: [0.5, 0.35], ankle: [0.7, 0.85] } as const;
  const up = P2({ ...pike, shoulder: [0.35, 0.6], elbow: [0.325, 0.725], wrist: [0.3, 0.85] });
  const down = P2({ ...pike, shoulder: [0.32, 0.75], elbow: [0.4, 0.78], wrist: [0.3, 0.85] });
  it('counts with the hips high', () => {
    expect(run('pike', cycle(up, down, 3)).reps).toBe(3);
  });
  it('ignores normal push-ups; a flat pike counts only in easy mode', () => {
    expect(run('pike', cycle(pose({ ...plankBody, ...armsStraight }), pose({ ...plankBody, ...armsBent }), 2)).reps).toBe(0);
    const flat = { hip: [0.55, 0.52], ankle: [0.85, 0.7] } as const; // hip angle ~131° at the top
    const fUp = P2({ ...flat, shoulder: [0.3, 0.6], elbow: [0.3, 0.72], wrist: [0.3, 0.84] });
    const fDown = P2({ ...flat, shoulder: [0.3, 0.75], elbow: [0.38, 0.78], wrist: [0.3, 0.85] });
    expect(runEasy('pike', cycle(fUp, fDown, 2), false).reps).toBe(0);
    expect(runEasy('pike', cycle(fUp, fDown, 2), true).reps).toBe(2);
  });
});

describe('diamond push-ups', () => {
  const cam = 10;
  const vis = { hip: 0.4 };
  const up = { nose: [0, 52, 130], shoulder: [18, 58, 150], elbow: [20, 30, 150], wrist: [22, 3, 150], hip: [13, 40, 198] } as const;
  const down = { nose: [0, 12, 125], shoulder: [18, 15, 145], elbow: [32, 18, 160], wrist: [22, 3, 150], hip: [13, 12, 195] } as const;
  const narrow = (b: typeof up | typeof down) => ({ ...b, wrist: [4, 3, 150] }) as const;
  it('head-on: count only with the hands close together', () => {
    const s = run('diamond', cycle(project(narrow(up), cam, vis), project(narrow(down), cam, vis), 2));
    expect(s).toMatchObject({ reps: 2, view: 'front' });
    expect(run('diamond', cycle(project(up, cam, vis), project(down, cam, vis), 2)).reps).toBe(0);
    expect(run('pushups', cycle(project(up, cam, vis), project(down, cam, vis), 2)).reps).toBe(2);
  });
  it('from the side: count like push-ups, knees allowed', () => {
    expect(run('diamond', cycle(pose({ ...plankBody, ...armsStraight }), pose({ ...plankBody, ...armsBent }), 2)).reps).toBe(2);
  });
});

describe('glute bridge', () => {
  const legs = { shoulder: [0.2, 0.8], knee: [0.65, 0.6], ankle: [0.75, 0.8] } as const;
  const lowered = P2({ ...legs, hip: [0.45, 0.8] }); // 135°
  const bridged = P2({ ...legs, hip: [0.45, 0.69] }); // ~180°
  const half = P2({ ...legs, hip: [0.45, 0.74] }); // ~158°
  it('counts lifting and lowering the hips, half height only in easy mode', () => {
    expect(run('bridge', cycle(lowered, bridged, 3)).reps).toBe(3);
    expect(runEasy('bridge', cycle(lowered, half, 2, 5), false).reps).toBe(0);
    expect(runEasy('bridge', cycle(lowered, half, 2, 5), true).reps).toBe(2);
  });
  it('ignores bowing while standing', () => {
    const stand = P2({ shoulder: [0.5, 0.2], hip: [0.5, 0.5], knee: [0.5, 0.7], ankle: [0.5, 0.9] });
    const bow = P2({ shoulder: [0.3, 0.6], hip: [0.5, 0.5], knee: [0.5, 0.7], ankle: [0.5, 0.9] });
    expect(runEasy('bridge', cycle(bow, stand, 2), true).reps).toBe(0);
  });
});

describe('leg raises and knee raises', () => {
  const torso = { shoulder: [0.2, 0.8], hip: [0.5, 0.8] } as const;
  const down = P2({ ...torso, knee: [0.65, 0.8], ankle: [0.8, 0.8] });
  const up = P2({ ...torso, knee: [0.5, 0.65], ankle: [0.5, 0.5] });
  const bentDown = P2({ ...torso, knee: [0.65, 0.72], ankle: [0.8, 0.8] });
  const bentUp = P2({ ...torso, knee: [0.52, 0.62], ankle: [0.65, 0.6] });
  it('count straight legs to vertical; bent knees only in easy mode', () => {
    expect(run('legraises', cycle(down, up, 3)).reps).toBe(3);
    expect(runEasy('legraises', cycle(bentDown, bentUp, 2), false).reps).toBe(0);
    expect(runEasy('legraises', cycle(bentDown, bentUp, 2), true).reps).toBe(2);
  });
  it('need the torso flat on the floor', () => {
    const stand = P2({ shoulder: [0.5, 0.2], hip: [0.5, 0.5], knee: [0.5, 0.7], ankle: [0.5, 0.9] });
    const kneeUp = P2({ shoulder: [0.5, 0.2], hip: [0.5, 0.5], knee: [0.65, 0.45], ankle: [0.65, 0.65] });
    expect(runEasy('legraises', cycle(stand, kneeUp, 2), true).reps).toBe(0);
  });
  it('hanging knee raises: both knees up while hanging; easy = lying knee raises', () => {
    const body = { wrist: [0.5, 0.1], shoulder: [0.5, 0.25], hip: [0.5, 0.55] } as const;
    const hang = P2({ ...body, knee: [0.5, 0.75], ankle: [0.5, 0.95] });
    const raised = P2({ ...body, knee: [0.65, 0.5], ankle: [0.6, 0.7] });
    expect(run('kneeraises', cycle(hang, raised, 3)).reps).toBe(3);
    const oneKnee = pose({ ...both2({ ...body, ankle: [0.5, 0.95] }), 25: [0.65, 0.5], 26: [0.5, 0.75] });
    expect(run('kneeraises', cycle(hang, oneKnee, 2)).reps).toBe(0);
    const notHanging = { wrist: [0.5, 0.7], shoulder: [0.5, 0.25], hip: [0.5, 0.55] } as const;
    expect(run('kneeraises', cycle(P2({ ...notHanging, knee: [0.5, 0.75], ankle: [0.5, 0.95] }), P2({ ...notHanging, knee: [0.65, 0.5], ankle: [0.6, 0.7] }), 2)).reps).toBe(0);
    expect(runEasy('kneeraises', cycle(bentDown, bentUp, 2), true).reps).toBe(2);
    expect(runEasy('kneeraises', cycle(bentDown, bentUp, 2), true).exerciseId).toBe('kneeraises');
  });
});

describe('hollow hold', () => {
  const good = P2({ hip: [0.5, 0.8], shoulder: [0.25, 0.72], knee: [0.65, 0.76], ankle: [0.8, 0.72] });
  const tucked = P2({ hip: [0.5, 0.8], shoulder: [0.25, 0.72], knee: [0.6, 0.68], ankle: [0.72, 0.72] });
  it('times only with shoulders and straight legs lifted', () => {
    expect(holdSec('hollow', good)).toBe(2);
    expect(holdSec('hollow', P2({ hip: [0.5, 0.8], shoulder: [0.25, 0.8], knee: [0.65, 0.76], ankle: [0.8, 0.72] }))).toBe(0); // shoulders down
    expect(holdSec('hollow', P2({ hip: [0.5, 0.8], shoulder: [0.25, 0.72], knee: [0.65, 0.8], ankle: [0.8, 0.8] }))).toBe(0); // legs down
  });
  it('accepts bent knees only in easy mode', () => {
    expect(holdSec('hollow', tucked)).toBe(0);
    expect(holdSec('hollow', tucked, true)).toBe(2);
  });
  it('does not take a face-down pose (superman) as hollow hold', () => {
    const faceDown = pose({ ...both2({ hip: [0.5, 0.8], shoulder: [0.25, 0.72], knee: [0.65, 0.76], ankle: [0.8, 0.72], ear: [0.24, 0.68] }), 0: [0.2, 0.71] });
    expect(holdSec('hollow', faceDown)).toBe(0);
  });
});

describe('superman', () => {
  const head = { ear: [0.28, 0.72] } as const;
  const good = pose({ ...both2({ ...head, hip: [0.5, 0.8], shoulder: [0.3, 0.74], wrist: [0.12, 0.7], knee: [0.65, 0.79], ankle: [0.8, 0.77] }), 0: [0.25, 0.74] });
  const armsOnly = pose({ ...both2({ ...head, hip: [0.5, 0.8], shoulder: [0.3, 0.78], wrist: [0.12, 0.72], knee: [0.65, 0.81], ankle: [0.8, 0.82] }), 0: [0.25, 0.76] });
  it('times arms, chest and legs lifted; arms only in easy mode', () => {
    expect(holdSec('superman', good)).toBe(2);
    expect(holdSec('superman', armsOnly)).toBe(0);
    expect(holdSec('superman', armsOnly, true)).toBe(2);
  });
  it('ignores lying with the arms beside the body, and lying face up', () => {
    expect(holdSec('superman', P2({ hip: [0.5, 0.8], shoulder: [0.3, 0.74], wrist: [0.5, 0.8], knee: [0.65, 0.79], ankle: [0.8, 0.77] }), true)).toBe(0);
    const faceUp = pose({ ...both2({ hip: [0.5, 0.8], shoulder: [0.3, 0.74], wrist: [0.12, 0.7], knee: [0.65, 0.79], ankle: [0.8, 0.77], ear: [0.28, 0.74] }), 0: [0.26, 0.69] });
    expect(holdSec('superman', faceUp)).toBe(0);
  });
});

describe('side plank (seen from the front)', () => {
  const sh = { 11: [0.25, 0.55], 12: [0.25, 0.65] } as const;
  const good = pose({ ...sh, 23: [0.5, 0.65], 24: [0.5, 0.71], 25: [0.64, 0.72], 26: [0.64, 0.78], 27: [0.78, 0.78], 28: [0.78, 0.82] });
  const sagging = pose({ ...sh, 23: [0.5, 0.77], 24: [0.5, 0.83], 25: [0.64, 0.8], 26: [0.64, 0.84], 27: [0.78, 0.78], 28: [0.78, 0.82] });
  const knees = pose({ ...sh, 23: [0.45, 0.66], 24: [0.45, 0.72], 25: [0.65, 0.76], 26: [0.65, 0.8], 27: [0.45, 0.82], 28: [0.45, 0.86] });
  it('times only a straight, raised body', () => {
    expect(holdSec('sideplank', good)).toBe(2);
    expect(runEasy('sideplank', times(good, 3), false).view).toBe('front');
    expect(holdSec('sideplank', sagging)).toBe(0);
  });
  it('accepts the knee version only in easy mode', () => {
    expect(holdSec('sideplank', knees)).toBe(0);
    expect(holdSec('sideplank', knees, true)).toBe(2);
  });
  it('ignores standing facing the camera and asks to face the camera from the side', () => {
    const stand = pose({ 11: [0.42, 0.3], 12: [0.58, 0.3], 23: [0.46, 0.55], 24: [0.54, 0.55], 27: [0.46, 0.9], 28: [0.54, 0.9], 25: [0.46, 0.72], 26: [0.54, 0.72] });
    expect(holdSec('sideplank', stand)).toBe(0);
    const s = runEasy('sideplank', times(pose(both({ shoulder: [0.25, 0.6], hip: [0.5, 0.68], knee: [0.64, 0.74], ankle: [0.78, 0.8] })), 5), false);
    expect(s).toMatchObject({ holdMs: 0, wrongView: 'front' });
  });
});

describe('Bulgarian split squats', () => {
  // side view; the shoulders come down with the hips
  const [up, low] = [{ 11: [0.5, 0.2], 12: [0.5, 0.2] }, { 11: [0.46, 0.38], 12: [0.46, 0.38] }] as const;
  const top = pose({ ...up, 23: [0.5, 0.5], 24: [0.5, 0.5], 25: [0.55, 0.7], 27: [0.55, 0.9], 26: [0.35, 0.62], 28: [0.25, 0.7] });
  const bottom = pose({ ...low, 23: [0.45, 0.68], 24: [0.45, 0.68], 25: [0.62, 0.7], 27: [0.55, 0.9], 26: [0.3, 0.82], 28: [0.25, 0.7] });
  const floorTop = pose({ ...up, 23: [0.5, 0.5], 24: [0.5, 0.5], 25: [0.55, 0.7], 27: [0.55, 0.9], 26: [0.42, 0.7], 28: [0.3, 0.9] });
  const floorBottom = pose({ ...low, 23: [0.45, 0.68], 24: [0.45, 0.68], 25: [0.62, 0.7], 27: [0.55, 0.9], 26: [0.38, 0.86], 28: [0.25, 0.9] });
  it('count the front knee with the rear foot up', () => {
    expect(run('splitsquat', cycle(top, bottom, 3)).reps).toBe(3);
  });
  it('ignore a bent knee when the shoulders stay up (hip points dragged by the arms)', () => {
    for (const easy of [false, true]) {
      expect(runEasy('splitsquat', cycle(top, pose({ ...up, ...Object.fromEntries([23, 24, 25, 26, 27, 28].map((i) => [i, [bottom[i].x, bottom[i].y]])) }), 3), easy).reps).toBe(0);
      expect(runEasy('splitsquat', cycle(floorTop, pose({ ...up, ...Object.fromEntries([23, 24, 25, 26, 27, 28].map((i) => [i, [floorBottom[i].x, floorBottom[i].y]])) }), 3), easy).reps).toBe(0);
    }
  });
  it('need the rear foot raised; split squats with both feet down count only in easy mode', () => {
    expect(runEasy('splitsquat', cycle(floorTop, floorBottom, 2), false).reps).toBe(0);
    expect(runEasy('splitsquat', cycle(floorTop, floorBottom, 2), true).reps).toBe(2);
  });
});

describe('pistol squats', () => {
  // side view; the shoulders come down with the hips
  const sh = (x: number, y: number) => ({ 11: [x, y], 12: [x, y] }) as const;
  const top = pose({ ...sh(0.5, 0.2), 23: [0.5, 0.5], 24: [0.5, 0.5], 25: [0.5, 0.7], 27: [0.5, 0.9], 26: [0.55, 0.7], 28: [0.6, 0.85] });
  const bottom = pose({ ...sh(0.5, 0.55), 23: [0.4, 0.82], 24: [0.4, 0.82], 25: [0.55, 0.72], 27: [0.5, 0.9], 26: [0.6, 0.8], 28: [0.8, 0.78] }); // ~41°
  const chair = pose({ ...sh(0.4, 0.42), 23: [0.32, 0.7], 24: [0.32, 0.7], 25: [0.5, 0.7], 27: [0.5, 0.9], 26: [0.5, 0.72], 28: [0.7, 0.72] }); // 90°
  const squatDeep = pose({ ...sh(0.5, 0.55), 23: [0.4, 0.82], 24: [0.4, 0.82], 25: [0.55, 0.72], 27: [0.5, 0.9], 26: [0.55, 0.72], 28: [0.5, 0.9] });
  it('count one-leg squats from the side; a chair-depth one only in easy mode', () => {
    expect(run('pistol', cycle(top, bottom, 3)).reps).toBe(3);
    expect(runEasy('pistol', cycle(top, chair, 2), false).reps).toBe(0);
    expect(runEasy('pistol', cycle(top, chair, 2), true).reps).toBe(2);
  });
  it('ignore deep squats on both legs', () => {
    expect(runEasy('pistol', cycle(top, squatDeep, 3), true).reps).toBe(0);
  });
  it('ignore a bent standing knee when the shoulders stay up', () => {
    const fake = pose({ ...sh(0.5, 0.2), 23: [0.4, 0.82], 24: [0.4, 0.82], 25: [0.55, 0.72], 27: [0.5, 0.9], 26: [0.6, 0.8], 28: [0.8, 0.78] });
    for (const easy of [false, true]) expect(runEasy('pistol', cycle(top, fake, 3), easy).reps).toBe(0);
  });
  it('count from the front (hip drop over the standing foot)', () => {
    const shoulders = (y: number) => ({ 0: [0.5, y - 0.1], 11: [0.42, y], 12: [0.58, y] }) as const;
    const fTop = pose({ ...shoulders(0.3), 23: [0.47, 0.55], 24: [0.53, 0.55], 25: [0.47, 0.72], 26: [0.53, 0.72], 27: [0.47, 0.9], 28: [0.53, 0.9] });
    const fBottom = pose({ ...shoulders(0.5), 23: [0.47, 0.78], 24: [0.53, 0.78], 25: [0.47, 0.75], 26: [0.53, 0.74], 27: [0.47, 0.9], 28: [0.53, 0.7] });
    const fSquat = pose({ ...shoulders(0.5), 23: [0.47, 0.78], 24: [0.53, 0.78], 25: [0.45, 0.75], 26: [0.55, 0.75], 27: [0.47, 0.9], 28: [0.53, 0.9] });
    expect(run('pistol', cycle(fTop, fBottom, 3))).toMatchObject({ reps: 3, view: 'front' });
    expect(run('pistol', cycle(fTop, fSquat, 3)).reps).toBe(0);
  });
});

describe('jump squats', () => {
  // side view; the shoulders come down with the hips
  const stand = pose(both({ shoulder: [0.5, 0.2], hip: [0.5, 0.5], knee: [0.5, 0.7], ankle: [0.5, 0.9] }));
  const deep = pose(both({ shoulder: [0.4, 0.43], hip: [0.3, 0.7], knee: [0.5, 0.7], ankle: [0.5, 0.9] }));
  const air = pose(both({ shoulder: [0.5, 0.1], hip: [0.5, 0.4], knee: [0.5, 0.6], ankle: [0.5, 0.8] }));
  const rep = [...times(deep, 4), ...times(air, 2), ...times(stand, 4)];
  it('count a squat followed by a jump', () => {
    expect(run('jumpsquats', [...times(stand, 4), ...rep, ...rep, ...rep]).reps).toBe(3);
  });
  it('ignore squats without a jump and jumps without a squat', () => {
    expect(run('jumpsquats', cycle(stand, deep, 3)).reps).toBe(0);
    expect(run('jumpsquats', cycle(stand, air, 3, 2)).reps).toBe(0);
  });
  it('easy mode counts fast half squats without a jump', () => {
    const half = pose(both({ shoulder: [0.4, 0.29], hip: [0.327, 0.6], knee: [0.5, 0.7], ankle: [0.5, 0.9] }));
    expect(runEasy('jumpsquats', cycle(stand, half, 3), true)).toMatchObject({ reps: 3, exerciseId: 'jumpsquats' });
  });
});

describe('handstand', () => {
  const hs = P2({ wrist: [0.5, 0.9], elbow: [0.5, 0.8], shoulder: [0.5, 0.7], hip: [0.52, 0.45], ankle: [0.54, 0.15] });
  const pikeHold = P2({ wrist: [0.3, 0.9], elbow: [0.3, 0.8], shoulder: [0.3, 0.7], hip: [0.45, 0.4], ankle: [0.8, 0.6] });
  const standArmsUp = P2({ wrist: [0.5, 0.05], elbow: [0.5, 0.15], shoulder: [0.5, 0.3], hip: [0.5, 0.55], ankle: [0.5, 0.9] });
  it('times an upside-down straight body only', () => {
    expect(holdSec('handstand', hs)).toBe(2);
    expect(holdSec('handstand', standArmsUp)).toBe(0);
    expect(holdSec('handstand', pikeHold)).toBe(0);
  });
  it('easy: pike hold with the feet raised', () => {
    expect(holdSec('handstand', pikeHold, true)).toBe(2);
    expect(holdSec('handstand', standArmsUp, true)).toBe(0);
    // feet on the floor (normal downward dog) is not enough
    expect(holdSec('handstand', P2({ wrist: [0.3, 0.9], elbow: [0.3, 0.8], shoulder: [0.3, 0.7], hip: [0.45, 0.4], ankle: [0.7, 0.9] }), true)).toBe(0);
  });
});

describe('chin-ups', () => {
  it('count like pull-ups, and like Australian pull-ups in easy mode', () => {
    expectReps(film('chinups', reps((t) => pullup(t, 16), 3), [...FRONT, ...SIDE]), 3);
    expectReps(film('chinups', reps((t) => pullup(0.6 * t, 16), 3), [...FRONT, ...SIDE]), 0);
    expect(runEasy('chinups', cycle(ausExt, ausPull, 2), true)).toMatchObject({ reps: 2, exerciseId: 'chinups' });
  });
});

describe('L-sit', () => {
  const arms = { shoulder: [0.4, 0.4], elbow: [0.415, 0.575], wrist: [0.43, 0.75] } as const;
  const lsit = P2({ ...arms, hip: [0.42, 0.7], knee: [0.6, 0.69], ankle: [0.78, 0.68] });
  const tuck = P2({ ...arms, hip: [0.42, 0.7], knee: [0.55, 0.6], ankle: [0.6, 0.68] });
  const sitting = P2({ ...arms, hip: [0.42, 0.75], knee: [0.6, 0.75], ankle: [0.78, 0.75] });
  it('times straight legs off the floor; tuck only in easy mode', () => {
    expect(holdSec('lsit', lsit)).toBe(2);
    expect(holdSec('lsit', tuck)).toBe(0);
    expect(holdSec('lsit', tuck, true)).toBe(2);
  });
  it('ignores sitting on the floor with straight legs', () => {
    expect(holdSec('lsit', sitting)).toBe(0);
    expect(holdSec('lsit', sitting, true)).toBe(0);
  });
});

describe('calf raises', () => {
  const body = { shoulder: [0.5, 0.3], hip: [0.5, 0.55], knee: [0.5, 0.72] } as const;
  const flat = P2({ ...body, ankle: [0.5, 0.88], heel: [0.47, 0.92], toe: [0.6, 0.92] });
  // on the toes the whole body is higher (by about as much as the ankle)
  const raised = P2({ shoulder: [0.5, 0.27], hip: [0.5, 0.52], knee: [0.5, 0.69], ankle: [0.5, 0.85], heel: [0.48, 0.875], toe: [0.6, 0.92] });
  const small = P2({ shoulder: [0.5, 0.28], hip: [0.5, 0.53], knee: [0.5, 0.7], ankle: [0.5, 0.86], heel: [0.48, 0.89], toe: [0.6, 0.92] });
  it('count heel raises, small ones only in easy mode', () => {
    expect(run('calves', cycle(flat, raised, 3, 5)).reps).toBe(3);
    expect(runEasy('calves', cycle(flat, small, 2, 5), false).reps).toBe(0);
    expect(runEasy('calves', cycle(flat, small, 2, 5), true).reps).toBe(2);
  });
  it('need straight legs and visible feet', () => {
    const crouch = { shoulder: [0.45, 0.45], hip: [0.35, 0.7], knee: [0.55, 0.72] } as const;
    expect(run('calves', cycle(P2({ ...crouch, ankle: [0.5, 0.88], heel: [0.47, 0.92], toe: [0.6, 0.92] }), P2({ ...crouch, ankle: [0.5, 0.85], heel: [0.48, 0.875], toe: [0.6, 0.92] }), 2)).reps).toBe(0);
    // the heel point rises (or one heel is lifted) while hips and shoulders stay where they are
    const heelOnly = P2({ ...body, ankle: [0.5, 0.85], heel: [0.48, 0.875], toe: [0.6, 0.92] });
    for (const easy of [false, true]) expect(runEasy('calves', cycle(flat, heelOnly, 3, 5), easy).reps).toBe(0);
    const noFeet = flat.map((p, i) => (i >= 29 ? { ...p, visibility: 0.1 } : p));
    expect(step(initialScan('calves'), noFeet, 0)).toMatchObject({ bodyVisible: false, missing: ['Füße'] });
  });
});

describe('gentle stretch routine (easy)', () => {
  const legs = { 23: [0.53, 0.55], 24: [0.47, 0.55], 25: [0.53, 0.72], 26: [0.47, 0.72], 27: [0.53, 0.9], 28: [0.47, 0.9] } as const;
  it('accepts a shallower forward fold and lunge stretch only in easy mode', () => {
    const fold = pose({ ...legs, 15: [0.53, 0.66], 16: [0.47, 0.66] }); // hands at mid-thigh
    expect(STRETCH_POSES[0].check(fold, 1)).toBe(false);
    expect(STRETCH_POSES[0].check(fold, 1, true)).toBe(true);
    // front knee ~130°, back leg ~145°
    const lunge = pose({ 23: [0.5, 0.5], 24: [0.5, 0.5], 25: [0.65, 0.66], 27: [0.62, 0.9], 26: [0.4, 0.7], 28: [0.27, 0.88] });
    expect(STRETCH_POSES[4].check(lunge, 1)).toBe(false);
    expect(STRETCH_POSES[4].check(lunge, 1, true)).toBe(true);
    expect(STRETCH_POSES.filter((p) => p.easyHint).length).toBe(STRETCH_POSES.length);
  });
  it('keeps 30 s per pose in easy mode', () => {
    const fold = pose({ ...legs, 15: [0.53, 0.66], 16: [0.47, 0.66] });
    let s = initialScan(STRETCH);
    for (let i = 0; i <= 301; i++) s = step(s, fold, i * 100, 1, true);
    expect(s.poseIndex).toBe(1);
    expect(STRETCH_POSE_MS).toBe(30_000);
  });
});

describe('calisthenics: standing around never counts', () => {
  it('counts no reps and no hold time while fidgeting, from the front and the side', () => {
    for (const id of ['dips', 'pike', 'diamond', 'bridge', 'legraises', 'splitsquat', 'pistol', 'jumpsquats', 'kneeraises', 'calves', 'hollow', 'sideplank', 'superman', 'handstand', 'lsit']) {
      for (const easy of [false, true]) {
        for (const { s, at } of film(id, fidgeting, [...FRONT, 45, ...SIDE], easy)) {
          expect(s.reps, `${at} easy ${easy}`).toBe(0);
          expect(s.holdMs, `${at} easy ${easy}`).toBe(0);
        }
      }
    }
  });
});



// ---------- safety against false counts (real recordings: arms only during squats, plank head-on) ----------

describe('rep guards', () => {
  it('count a rep only after a down of 2 frames and 120 ms, and a whole rep of the minimum time', () => {
    const go = (values: number[], dt: number, minRep = 500) => {
      let tr: RepTrack = { phase: 'unknown' };
      let reps = 0;
      values.forEach((v, i) => {
        const r = trackStep(tr, v, 45, 135, i * dt, minRep);
        tr = r.track;
        if (r.rep) reps++;
      });
      return reps;
    };
    const up = (n: number) => Array<number>(n).fill(180);
    const down = (n: number) => Array<number>(n).fill(0);
    expect(go([...up(10), ...down(20), ...up(10)], 33)).toBe(1);
    expect(go([...up(10), ...down(1), ...up(10)], 100, 0)).toBe(0); // a single frame
    expect(go([...up(10), ...down(2), ...up(10)], 33, 0)).toBe(0); // 2 frames at 30 fps: 67 ms
    expect(go([...up(10), ...down(2), ...up(10)], 100, 0)).toBe(1); // 2 frames and 200 ms
    expect(go([...up(10), ...down(5), ...up(10)], 33)).toBe(0); // 0.2 s for the whole rep
    expect(go([...up(10), ...down(5), ...up(10)], 33, 150)).toBe(1); // fine where reps are that fast
    // the gap between the thresholds keeps the down going
    expect(go([...up(5), ...down(4), ...Array<number>(12).fill(90), ...up(5)], 33)).toBe(1);
  });

  it('do not count fast single-frame dips at camera speed', () => {
    // side view squat and push-up: one bad frame every 0.5 s
    const stand = pose({ 11: [0.5, 0.2], 12: [0.5, 0.2], 23: [0.5, 0.5], 24: [0.5, 0.5], 25: [0.5, 0.7], 26: [0.5, 0.7], 27: [0.5, 0.9], 28: [0.5, 0.9] });
    const deep = pose({ 11: [0.4, 0.43], 12: [0.4, 0.43], 23: [0.3, 0.7], 24: [0.3, 0.7], 25: [0.5, 0.7], 26: [0.5, 0.7], 27: [0.5, 0.9], 28: [0.5, 0.9] });
    const flicker = (a: Point[], b: Point[]) => Array.from({ length: 90 }, (_, i) => (i % 15 === 7 ? b : a));
    expect(runRaw('squats', flicker(stand, deep), 33).reps).toBe(0);
    const up = pose({ ...plankBody, ...armsStraight });
    const down = pose({ ...plankBody, ...armsBent });
    expect(runRaw('pushups', flicker(up, down), 33).reps).toBe(0);
    // two frames in a row are not enough either
    const flicker2 = Array.from({ length: 90 }, (_, i) => (i % 15 === 7 || i % 15 === 8 ? deep : stand));
    expect(runRaw('squats', flicker2, 33).reps).toBe(0);
    // while real reps at camera speed still count
    const real = [...Array<Point[]>(15).fill(stand), ...[0, 1, 2].flatMap(() => [...Array<Point[]>(20).fill(deep), ...Array<Point[]>(20).fill(stand)])];
    expect(runRaw('squats', real, 33).reps).toBe(3);
  });
});

describe('stable view', () => {
  it('switches only after the other view was seen 5 frames in a row and 300 ms', () => {
    let lock = settleView(undefined, 'front', 0);
    expect(lock.view).toBe('front');
    // flapping every frame never switches
    for (let i = 1; i < 60; i++) lock = settleView(lock, i % 2 ? 'side' : 'front', i * 33);
    expect(lock.view).toBe('front');
    // two side, one unclear, two side: the unclear frame breaks the streak
    for (const [i, v] of (['side', 'side', undefined, 'side', 'side', 'front'] as const).entries()) lock = settleView(lock, v, 2000 + i * 100);
    expect(lock.view).toBe('front');
    // 5 frames but only 133 ms: not yet; at 300 ms: switched
    let t = 3000;
    for (let i = 0; i < 5; i++) lock = settleView(lock, 'side', (t += 33));
    expect(lock.view).toBe('front');
    for (let i = 0; i < 6; i++) lock = settleView(lock, 'side', (t += 33));
    expect(lock.view).toBe('side');
  });

  it('a view switch clears the phase, so it can never complete a rep', () => {
    // squat down seen from the side, then the player is seen head-on standing
    for (const cam of CAMS) {
      const frames = [...times3(STAND, 6), ...times3(squat(1), 8)].map((f) => shoot(f, { yaw: 90, ...cam }));
      const front = times3(STAND, 10).map((f) => shoot(f, { yaw: 0, ...cam }));
      const s = play('squats', [...frames, ...front]);
      expect(s.reps, `phone ${cam.h} cm`).toBe(0);
      expect(s.view).toBe('front');
    }
  });

  it('keeps the view while single frames flip, and counts real squats through it', () => {
    const r = rng(5);
    for (const cam of CAMS) {
      // at 30 frames a second (each 100 ms beat three times); every 4th frame MediaPipe puts the
      // nose beside the shoulders, so that frame alone looks like a side view
      const frames = reps(squat, 3).flatMap((f) => [0, 1, 2].map(() => shoot(f, { yaw: 0, ...cam }))).map((g, i) => {
        if (i % 4 === 2) g[0] = { ...g[0], x: g[0].x + 0.25 * (r() > 0 ? 1 : -1) };
        return g;
      });
      let s = initialScan('squats');
      const views = new Set<string | undefined>();
      frames.forEach((f, i) => {
        s = step(s, f, i * 33);
        views.add(s.view);
      });
      expect(s.reps, `phone ${cam.h} cm`).toBe(3);
      expect([...views]).toEqual(['front']);
    }
  });
});

/** Deterministic pseudo-random numbers in [-1, 1). */
function rng(seed: number) {
  return () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648) * 2 - 1;
}

describe('squats: moving only the arms never counts', () => {
  // Real recording: standing upright with straight legs, crossing the arms in front of the chest and
  // swinging them past the hips. MediaPipe then drags the hip points toward the hands, snaps the
  // knees together or up, and the view flips between front and side from frame to frame.
  const cross: Skel = { ...STAND, elbow: sym(17, 20, 128), wrist: [[-12, 25, 142], [12, 25, 142]] };
  const pastHips: Skel = { ...STAND, elbow: sym(19, 10, 118), wrist: sym(9, 22, 93) };
  const out: Skel = { ...STAND, elbow: sym(30, 0, 122), wrist: sym(42, 0, 102) };
  const armCycle = [STAND, STAND, cross, cross, cross, STAND, pastHips, pastHips, pastHips, out, out, STAND];
  const moves = Array.from({ length: 5 }, () => armCycle).flat();

  /** Corrupt the landmarks the way MediaPipe did while the hands passed the hips. */
  function glitch(lm: Point[], sk: Skel, i: number, r: () => number): Point[] {
    const g = lm.map((p) => ({ ...p, x: p.x + 0.004 * r(), y: p.y + 0.004 * r() }));
    if (sk === pastHips || sk === cross) {
      const sw = Math.abs(g[11].x - g[12].x);
      const k = sk === pastHips ? 1 : 0.5;
      // hips pulled down toward the hands, knees snapped together and up, one leg line bent
      for (const h of [23, 24]) g[h] = { ...g[h], y: g[h].y + k * 0.9 * sw };
      const kx = (g[25].x + g[26].x) / 2;
      g[25] = { ...g[25], x: kx + 0.1 * sw, y: g[25].y - k * 0.8 * sw };
      g[26] = { ...g[26], x: kx - 0.1 * sw, y: g[26].y - k * 0.5 * sw };
      // and every other frame the view looks like the side (nose beside the shoulders)
      if (i % 2) g[0] = { ...g[0], x: Math.max(g[11].x, g[12].x) + 0.6 * sw };
    }
    return g;
  }

  it('counts 0 squats from the front, also with jumping hip and knee points and a flipping view', () => {
    for (const cam of CAMS) {
      for (const easy of [false, true]) {
        const r = rng(11);
        const frames = moves.map((sk, i) => glitch(shoot(sk, { yaw: 0, ...cam }), sk, i, r));
        expect(play('squats', frames, 100, easy).reps, `phone ${cam.h} cm, easy ${easy}`).toBe(0);
        expect(play('lunges', frames, 100, easy).reps, `lunges, phone ${cam.h} cm`).toBe(0);
        // the same at camera speed, the glitches landing abruptly
        const raw = moves.flatMap((sk, i) => [0, 1, 2].map((j) => glitch(shoot(sk, { yaw: 0, ...cam }), sk, i * 3 + j, r)));
        expect(runRaw('squats', raw, 33).reps, `raw, phone ${cam.h} cm`).toBe(0);
        expect(play('jumpsquats', frames, 100, easy).reps).toBe(0);
      }
    }
  });

  it('counts 0 squats from the side when the hips and the knee angle glitch but the shoulders stay', () => {
    for (const cam of CAMS) {
      const r = rng(4);
      const frames = moves.map((sk) => {
        const g = shoot(sk, { yaw: 90, ...cam }).map((p) => ({ ...p, x: p.x + 0.004 * r(), y: p.y + 0.004 * r() }));
        if (sk === pastHips) {
          // hips dragged down and forward to the hands: knee angle about 100°
          for (const h of [23, 24]) g[h] = { ...g[h], x: g[h].x + 0.08, y: g[h].y + 0.09 };
        }
        return g;
      });
      expect(play('squats', frames).reps, `phone ${cam.h} cm`).toBe(0);
      expect(play('lunges', frames).reps, `lunges, phone ${cam.h} cm`).toBe(0);
    }
  });

  it('does not run the wall sit timer while standing and moving the arms (dragged hip points)', () => {
    for (const cam of CAMS) {
      const r = rng(7);
      const front = moves.map((sk, i) => glitch(shoot(sk, { yaw: 0, ...cam }), sk, i, r));
      const side = moves.map((sk) => {
        const g = shoot(sk, { yaw: 90, ...cam });
        if (sk === pastHips) for (const h of [23, 24]) g[h] = { ...g[h], x: g[h].x + 0.08, y: g[h].y + 0.09 };
        return g;
      });
      for (const easy of [false, true]) {
        expect(scanAmount(play('wallsit', front, 100, easy)), `front, phone ${cam.h} cm, easy ${easy}`).toBe(0);
        expect(scanAmount(play('wallsit', side, 100, easy)), `side, phone ${cam.h} cm, easy ${easy}`).toBe(0);
      }
      // standing first, then a real wall sit: the timer runs
      for (const yaw of [0, 90]) expect(scanAmount(play('wallsit', [...times3(STAND, 5), ...times3(wallsit(95), 21)].map((f) => shoot(f, { yaw, ...cam })))), `yaw ${yaw}`).toBeGreaterThanOrEqual(1);
    }
  });

  it('still counts real squats with shaky landmarks, from the front and the side', () => {
    for (const [yaw, cam] of [[0, CAMS[0]], [0, CAMS[1]], [20, CAMS[2]], [90, CAMS[1]], [-90, CAMS[0]]] as const) {
      const r = rng(yaw + cam.h);
      const frames = reps(squat, 3).map((f) => shoot(f, { yaw, ...cam }).map((p) => ({ ...p, x: p.x + 0.004 * r(), y: p.y + 0.004 * r() })));
      expect(play('squats', frames).reps, `yaw ${yaw}, phone ${cam.h} cm`).toBe(3);
    }
  });
});

describe('forearm plank head-on, arms only', () => {
  // as in 'plank head-on': phone 10 cm above the floor in front of the head
  const plank = { nose: [0, 25, 130], shoulder: [18, 30, 150], elbow: [15, 5, 150], wrist: [8, 5, 120], hip: [13, 23, 200] } as const;

  /** MediaPipe's guess for the hidden hips in the real recording: low between the elbows, reported as seen. */
  function hipsOnTheFloor(lm: Point[], vis = 0.9): Point[] {
    const g = lm.map((p) => ({ ...p }));
    const elbowY = (g[13].y + g[14].y) / 2;
    const sw = Math.abs(g[11].x - g[12].x);
    g[23] = { x: 0.5 + 0.2 * sw, y: elbowY + 0.1 * sw, visibility: vis };
    g[24] = { x: 0.5 - 0.2 * sw, y: elbowY + 0.15 * sw, visibility: vis };
    return g;
  }

  it('runs the timer with the hips guessed near the floor between the elbows', () => {
    for (const cam of [10, 30, 50]) {
      for (const easy of [false, true]) {
        const r = rng(cam);
        const f = Array.from({ length: 31 }, () => hipsOnTheFloor(project(plank, cam)).map((p) => ({ ...p, x: p.x + 0.003 * r(), y: p.y + 0.003 * r() })));
        const s = play('plank', f, 100, easy);
        expect(s, `phone ${cam} cm`).toMatchObject({ view: 'front', bodyVisible: true });
        expect(scanAmount(s), `phone ${cam} cm, easy ${easy}`).toBeGreaterThanOrEqual(2);
        expect(s.missing).toBeUndefined();
      }
    }
  });

  it('also with the hips, knees and feet not seen at all, and never asks for them', () => {
    const s = play('plank', times(project(plank, 10, { hip: 0 }), 21));
    expect(scanAmount(s)).toBe(2);
    expect(s.missing).toBeUndefined();
    const noShoulders = play('plank', times(project(plank, 10, { hip: 0, shoulder: 0.2 }), 5));
    expect(noShoulders.missing).toEqual(['Schultern']);
    const pushNoHips = play('pushups', times(project({ ...plank, elbow: [20, 30, 150], wrist: [22, 3, 150] }, 10, { hip: 0 }), 5));
    expect(pushNoHips.missing ?? []).not.toContain('Hüfte');
    expect(pushNoHips.missing ?? []).not.toContain('Füße');
  });

  it('does not run while standing upright facing the camera with the elbows bent', () => {
    const body = { nose: [0, 165, 250], shoulder: [18, 145, 250], elbow: [21, 116, 252] } as const;
    const poses = [
      { ...body, wrist: [18, 116, 222] }, // forearms forward toward the camera
      { ...body, wrist: [16, 125, 235] }, // hands a little up
      { ...body, wrist: [26, 92, 245] }, // arms hanging, slightly bent
    ] as const;
    for (const p of poses) {
      for (const cam of [10, 60, 100, 140]) {
        for (const easy of [false, true]) {
          // the whole body in the picture (hips and knees seen) …
          const full = project({ ...p, hip: [13, 95, 250], knee: [12, 51, 252] }, cam);
          expect(scanAmount(play('plank', times(full, 21), 100, easy)), `full, phone ${cam}`).toBe(0);
          // … or close up, only head, shoulders and arms
          const close = project(p, cam);
          expect(scanAmount(play('plank', times(close, 21), 100, easy)), `close, phone ${cam}`).toBe(0);
        }
      }
    }
  });

  it('stops the timer while the shoulders move around', () => {
    const still = project(plank, 10);
    const r = rng(9);
    // rocking sideways by about half a shoulder width, once a second
    const swaying = Array.from({ length: 30 }, (_, i) => {
      const dx = 0.12 * Math.sin((2 * Math.PI * i) / 10);
      return still.map((p, k) => ([0, 11, 12].includes(k) ? { ...p, x: p.x + dx + 0.002 * r() } : p));
    });
    const s = play('plank', [...times(still, 11), ...swaying]);
    // of the 4 s, the 1 s still and at most about a third of the rocking (near the middle)
    expect(scanAmount(s)).toBeLessThanOrEqual(2);
    expect(scanAmount(play('plank', times(still, 41)))).toBe(4);
  });
});

describe('every other exercise: moving the wrong body part never counts', () => {
  it('sit-ups: pulling the knees to the chest while lying flat', () => {
    const lying = pose(both({ shoulder: [0.2, 0.8], hip: [0.5, 0.8], knee: [0.65, 0.7] }));
    const tuck = pose(both({ shoulder: [0.2, 0.8], hip: [0.5, 0.8], knee: [0.35, 0.6] })); // hip angle ~53°
    for (const easy of [false, true]) expect(runEasy('situps', cycle(lying, tuck, 3), easy).reps).toBe(0);
    expectReps(film('situps', alternate(situp(0), situp(1), 3), SIDE, false, CAMS.slice(1)), 3);
  });

  it('band rows: curls from the side (the elbow stays under the shoulder)', () => {
    expectReps(film('rows', alternate(curl(0), curl(140), 3), SIDE), 0);
    expectReps(film('rows', alternate(row('ext'), row('pull'), 3), SIDE, false, CAMS.slice(1)), 3);
  });

  it('pike push-ups: bent over, bending only the arms in the air', () => {
    const pike = { hip: [0.5, 0.35], ankle: [0.7, 0.85], shoulder: [0.35, 0.6] } as const;
    const straight = P2({ ...pike, elbow: [0.325, 0.725], wrist: [0.3, 0.85] });
    const bent = P2({ ...pike, elbow: [0.42, 0.7], wrist: [0.33, 0.75] }); // ~84°, hands up, shoulders stay
    for (const easy of [false, true]) expect(runEasy('pike', cycle(straight, bent, 3), easy).reps).toBe(0);
  });

  it('glute bridge: opening the hip angle with the knees while the hips stay on the floor', () => {
    const lowered = P2({ shoulder: [0.2, 0.8], knee: [0.65, 0.6], ankle: [0.75, 0.8], hip: [0.45, 0.8] });
    const kneesDown = P2({ shoulder: [0.2, 0.8], knee: [0.65, 0.73], ankle: [0.75, 0.8], hip: [0.45, 0.8] }); // hip angle ~161°
    for (const easy of [false, true]) expect(runEasy('bridge', cycle(lowered, kneesDown, 3), easy).reps).toBe(0);
  });

  it('leg raises: one leg only, when both legs are seen', () => {
    const torso = both2({ shoulder: [0.2, 0.8], hip: [0.5, 0.8] });
    const down = pose({ ...torso, 25: [0.65, 0.8], 27: [0.8, 0.8], 26: [0.65, 0.8], 28: [0.8, 0.8] });
    const oneUp = pose({ ...torso, 25: [0.5, 0.65], 27: [0.5, 0.5], 26: [0.65, 0.8], 28: [0.8, 0.8] });
    const bothUp = pose({ ...torso, 25: [0.5, 0.65], 27: [0.5, 0.5], 26: [0.5, 0.65], 28: [0.5, 0.5] });
    expect(run('legraises', cycle(down, oneUp, 3)).reps).toBe(0);
    expect(run('legraises', cycle(down, bothUp, 3)).reps).toBe(3);
    // the far leg hidden: the near one is enough
    const hidden = (f: Point[]) => f.map((p, i) => ([26, 28].includes(i) ? { ...p, visibility: 0.2 } : p));
    expect(run('legraises', cycle(hidden(down), hidden(oneUp), 3)).reps).toBe(3);
  });

  it('hanging knee raises: sitting down on a chair with the arms up', () => {
    const hang = P2({ wrist: [0.5, 0.1], shoulder: [0.5, 0.25], hip: [0.5, 0.55], knee: [0.5, 0.75], ankle: [0.5, 0.95] });
    const sit = P2({ wrist: [0.5, 0.3], shoulder: [0.5, 0.45], hip: [0.5, 0.75], knee: [0.75, 0.75], ankle: [0.75, 0.95] });
    expect(run('kneeraises', cycle(hang, sit, 3)).reps).toBe(0);
  });

  it('handstand: a shoulder stand (hands on the floor beside the shoulders)', () => {
    const shoulderStand = P2({ shoulder: [0.5, 0.85], elbow: [0.6, 0.86], wrist: [0.7, 0.86], hip: [0.52, 0.6], ankle: [0.54, 0.3] });
    expect(holdSec('handstand', shoulderStand)).toBe(0);
  });

  it('L-sit: sitting on a chair with the arms hanging beside it and the legs stretched out', () => {
    const chair = P2({ shoulder: [0.4, 0.4], elbow: [0.415, 0.6], wrist: [0.43, 0.85], hip: [0.42, 0.7], knee: [0.6, 0.69], ankle: [0.78, 0.68] });
    for (const easy of [false, true]) expect(holdSec('lsit', chair, easy)).toBe(0);
  });

  it('stretch routine: standing on one leg is no lunge stretch', () => {
    const legs = { 0: [0.5, 0.15], 11: [0.5, 0.3], 12: [0.5, 0.3], 23: [0.5, 0.55], 24: [0.5, 0.55], 25: [0.5, 0.72], 27: [0.5, 0.9] } as const;
    const kneeForward = pose({ ...legs, 26: [0.62, 0.56], 28: [0.62, 0.73] });
    const heelBack = pose({ ...legs, 26: [0.5, 0.72], 28: [0.36, 0.62] });
    for (const f of [kneeForward, heelBack]) for (const easy of [false, true]) expect(STRETCH_POSES[4].check(f, 1, easy)).toBe(false);
  });
});

describe('slower cameras (10–15 fps)', () => {
  /** `n` reps of `f` (0 → 1 → 0 on a cosine), `repMs` each, filmed at `fps` without in-between frames. */
  function live(ex: string, f: (t: number) => Skel, n: number, repMs: number, fps: number, yaw: number) {
    let s = initialScan(ex);
    const end = 1000 + n * repMs + 1000;
    for (let t = 0; t <= end; t += 1000 / fps) {
      const u = t < 1000 || t > 1000 + n * repMs ? 0 : ((t - 1000) % repMs) / repMs;
      s = step(s, shoot(f((1 - Math.cos(2 * Math.PI * u)) / 2), { yaw, ...CAMS[1] }), t);
    }
    return s.reps;
  }

  it('count fast real reps: the smoothing and the jump limit follow the frame time', () => {
    for (const fps of [10, 15]) {
      // fast squats: 0.8 s from the front, 1 s from the side
      expect(live('squats', squat, 5, 800, fps, 0), `squats front ${fps} fps`).toBe(5);
      expect(live('squats', squat, 5, 1000, fps, 90), `squats side ${fps} fps`).toBe(5);
      // curls of 1.2 s from the side, 1 s from the front
      expect(live('curls', (t) => curl(140 * t), 5, 1200, fps, 90), `curls side ${fps} fps`).toBe(5);
      expect(live('curls', (t) => curl(140 * t), 5, 1000, fps, 0), `curls front ${fps} fps`).toBe(5);
    }
  });

  it('a single frame below the threshold is a full down at 10 fps, but not at 30 fps', () => {
    const go = (dt: number) => {
      let tr: RepTrack = { phase: 'unknown' };
      let reps = 0;
      // one frame below, then a slow way up through the gap (so MIN_DOWN_MS is met either way)
      [180, 180, 0, 90, 90, 90, 90, 180].forEach((v, i) => {
        const r = trackStep(tr, v, 45, 135, i * dt, 0);
        tr = r.track;
        reps += r.rep ? 1 : 0;
      });
      return reps;
    };
    expect(go(100)).toBe(1); // 10 fps
    expect(go(1000 / 30)).toBe(0); // 30 fps: a single frame is no down
  });
});

describe('nobody in the picture', () => {
  it('reports the body as not visible instead of asking to turn, also after a locked view', () => {
    const side = shoot(STAND, { yaw: 90, ...CAMS[1] });
    for (const id of ['jacks', 'situps']) {
      const frames = id === 'jacks' ? side : shoot(STAND, { yaw: 0, ...CAMS[1] });
      const s = play(id, [...times(frames, 5), undefined, undefined]);
      expect(s.bodyVisible, id).toBe(false);
      expect(s.wrongView, id).toBeUndefined();
    }
  });
});

describe('jumping jacks: fast, hip-width and partial moves', () => {
  /** Between standing (t = 0) and open (t = 1); `closedLat` = ankle distance from the middle when closed. */
  const jack = (t: number, closedLat = 12): Skel => ({
    ...STAND,
    elbow: sym(20 + 20 * t, 0, 115 + 55 * t),
    wrist: sym(20 + 30 * t, 3 - 3 * t, 88 + 107 * t),
    knee: sym(12 + 13 * t, 2 - 2 * t, 51),
    ankle: sym(closedLat + (38 - closedLat) * t, 0, 8),
  });
  /** Frame by frame at `fps`, no in-between frames (a slow phone camera). */
  function raw(frames: Skel[], yaw: number, cam: Omit<Cam, 'yaw'>, fps: number) {
    let s = initialScan('jacks');
    frames.forEach((f, i) => (s = step(s, shoot(f, { yaw, ...cam }), (i * 1000) / fps)));
    return s;
  }
  it('counts fast jacks at 15 fps with only one or two frames open', () => {
    // about 0.6 s per jack: the open position shows on 1–2 frames
    const oneOpen = [0, 0.33, 0.67, 1, 0.67, 0.33, 0, 0, 0];
    const twoOpen = [0, 0.33, 0.67, 1, 1, 0.67, 0.33, 0, 0];
    // very fast arms: from the hips to over the head in two frames
    const quick = [0, 0.5, 1, 0.5, 0, 0, 0, 0, 0];
    for (const seq of [oneOpen, twoOpen, quick]) {
      const frames = [...times3(jack(0), 4), ...Array.from({ length: 4 }, () => seq.map((t) => jack(t))).flat()];
      for (const cam of CAMS) expect(raw(frames, 0, cam, 15).reps, `${seq.join()} phone ${cam.h}`).toBe(4);
    }
  });
  it('counts landing in a hip-width stance', () => {
    // feet about 1.15 shoulder widths apart when closed (the old fixed limit was 1.1)
    const frames = [...times3(jack(0, 21), 4), ...Array.from({ length: 3 }, () => [0, 0.33, 0.67, 1, 1, 0.67, 0.33, 0, 0].map((t) => jack(t, 21))).flat()];
    for (const cam of CAMS) expect(raw(frames, 0, cam, 15).reps, `phone ${cam.h}`).toBe(3);
    expectReps(film('jacks', alternate(jack(0, 21), jack(1, 21), 3), FRONT), 3);
  });
  it('does not count arms only or legs only', () => {
    const armsOnly: Skel = { ...jack(1), knee: STAND.knee, ankle: STAND.ankle };
    const legsOnly: Skel = { ...jack(0), knee: jack(1).knee, ankle: jack(1).ankle };
    expectReps(film('jacks', alternate(STAND, armsOnly, 3), FRONT), 0);
    expectReps(film('jacks', alternate(STAND, legsOnly, 3), FRONT), 0);
    // arms up and a hip-width step only
    expectReps(film('jacks', alternate(STAND, { ...armsOnly, ankle: sym(21, 0, 8) }, 3), FRONT), 0);
    for (const cam of CAMS) {
      expect(raw([...times3(STAND, 4), ...Array.from({ length: 4 }, () => [STAND, armsOnly, armsOnly, STAND, STAND]).flat()], 0, cam, 15).reps).toBe(0);
      expect(raw([...times3(STAND, 4), ...Array.from({ length: 4 }, () => [STAND, legsOnly, legsOnly, STAND, STAND]).flat()], 0, cam, 15).reps).toBe(0);
    }
  });
  it('does not count waving the arms in a medium stance after wide jacks', () => {
    // wide jacks (feet about 3 shoulder widths open), then arms only with the feet 1.5–1.8 shoulder widths apart
    const wide = (t: number): Skel => ({ ...jack(t), knee: sym(12 + 22 * t, 2 - 2 * t, 51), ankle: sym(12 + 42 * t, 0, 8) });
    for (const lat of [27, 30, 32]) {
      const stance: Skel = { ...STAND, knee: sym(lat - 2, 2, 51), ankle: sym(lat, 0, 8) };
      const arms: Skel = { ...stance, elbow: jack(1).elbow, wrist: jack(1).wrist };
      const seq = [0, 0.33, 0.67, 1, 1, 0.67, 0.33, 0, 0];
      const jacks = [...times3(wide(0), 4), ...Array.from({ length: 3 }, () => seq.map(wide)).flat()];
      const waving = [...times3(stance, 5), ...Array.from({ length: 3 }, () => [...times3(arms, 4), ...times3(stance, 5)]).flat()];
      for (const cam of CAMS) expect(raw([...jacks, ...waving], 0, cam, 15).reps, `stance ${lat}, phone ${cam.h}`).toBe(3);
      expectReps(film('jacks', [...alternate(wide(0), wide(1), 3), ...alternate(stance, arms, 3)], FRONT), 3);
    }
  });
  it('keeps counting when the feet blur during the jump', () => {
    const seq = [0, 0.33, 0.67, 1, 1, 0.67, 0.33, 0, 0];
    let s = initialScan('jacks');
    [0, 0, 0, 0, ...seq, ...seq, ...seq].forEach((t, i) => {
      // in the air the feet are only half seen
      const vis = t > 0 ? { ankle: 0.35 } : undefined;
      s = step(s, shoot(jack(t), { yaw: 0, ...CAMS[1], vis }), (i * 1000) / 15);
    });
    expect(s.reps).toBe(3);
  });
});

describe('leg raises head-on', () => {
  /** Lying on the back, head toward +fwd: straight legs raised `deg` from the floor (90 = vertical). */
  const lying = (lDeg: number, rDeg = lDeg): Skel => {
    const leg = (lat: number, deg: number) => ({ knee: [lat, -44 * Math.cos(rad(deg)), 12 + 44 * Math.sin(rad(deg))] as V3, ankle: [lat, -86 * Math.cos(rad(deg)), 12 + 86 * Math.sin(rad(deg))] as V3 });
    const [l, r] = [leg(12, lDeg), leg(-12, rDeg)];
    return { nose: sym(0, 68, 18), shoulder: sym(18, 50, 12), elbow: sym(20, 25, 6), wrist: sym(20, 0, 4), hip: sym(12, 0, 12), knee: [l.knee, r.knee], ankle: [l.ankle, r.ankle] };
  };
  /** Easy: knees bent, t = 0 feet on the floor … 1 knees over the hips, shins about level. */
  const bent = (t: number): Skel => ({ ...lying(0), knee: sym(12, -32 + 32 * t, 45 + 11 * t), ankle: sym(12, -60 + 18 * t, 8 + 48 * t) });
  const AT_FEET = 180;
  const FLOOR_CAMS = [{ h: 10, dist: 320 }, { h: 40, dist: 300 }, { h: 80, dist: 300 }];

  it('count from the feet (and the head) with straight legs to vertical', () => {
    const runs = film('legraises', reps((t) => lying(90 * t), 3), [AT_FEET], false, FLOOR_CAMS);
    expectReps(runs, 3);
    expectView(runs, 'front');
    for (const { s, at } of runs) expect(s.wrongView, at).toBeUndefined();
    expectReps(film('legraises', reps((t) => lying(90 * t), 3), [0], false, [{ h: 10, dist: 320 }, { h: 30, dist: 300 }]), 3);
    expectReps(film('legraises', alternate(lying(0), lying(90), 3), [AT_FEET], false, FLOOR_CAMS), 3);
  });
  it('do not count one leg only', () => {
    expectReps(film('legraises', reps((t) => lying(90 * t, 0), 3), [AT_FEET], false, FLOOR_CAMS), 0);
    expectReps(film('legraises', reps((t) => lying(0, 90 * t), 3), [AT_FEET], false, FLOOR_CAMS), 0);
  });
  it('do not count half raises (both legs to 40–50°) from the feet after full ones, phone low', () => {
    // from the feet the legs come toward the camera: 45° already shows 85–90 % of the rise of a full raise
    for (const deg of [40, 45, 50]) {
      const frames = [...reps((t) => lying(90 * t), 2), ...reps((t) => lying(deg * t), 3).slice(4)];
      expectReps(film('legraises', frames, [AT_FEET], false, FLOOR_CAMS), 2);
    }
    // full raises after half ones still count (known limit: half raises before any full one are
    // measured against themselves, so those may count)
    for (const { s, at } of film('legraises', [...reps((t) => lying(45 * t), 2), ...reps((t) => lying(90 * t), 3).slice(4)], [AT_FEET], false, FLOOR_CAMS)) expect(s.reps, at).toBeGreaterThanOrEqual(3);
  });
  it('keep counting from the feet when the raised legs hide the hips, but not for long', () => {
    /** Hips hidden (visibility 0.1) while the ankles are higher than `h` cm. */
    const hideHips = (frames: Skel[], h: number, cam: Omit<Cam, 'yaw'>) =>
      frames.map((f) => shoot(f, { yaw: AT_FEET, ...cam, vis: Math.min(f.ankle[0][2], f.ankle[1][2]) > h ? { hip: 0.1 } : undefined }));
    for (const cam of FLOOR_CAMS) {
      expect(play('legraises', hideHips(reps((t) => lying(90 * t), 3), 60, cam)).reps, `phone ${cam.h}`).toBe(3);
      // legs held up for 3 s with the hips hidden: the old hip height is not used for ever
      const held = play('legraises', hideHips([...reps((t) => lying(90 * t), 1), ...times3(lying(90), 30)], 60, cam));
      expect(held.bodyVisible, `phone ${cam.h}`).toBe(false);
      expect(held.missing, `phone ${cam.h}`).toContain('Hüfte');
    }
  });
  it('do not count standing or sitting and lifting a knee', () => {
    const highKnee: Skel = { ...STAND, knee: [[12, 2, 51], [-12, 40, 95]], ankle: [[12, 0, 8], [-12, 40, 53]] };
    const tuckJump: Skel = { ...STAND, knee: sym(12, 40, 95), ankle: sym(12, 40, 53) }; // both knees up (in the air)
    for (const easy of [false, true]) {
      expectReps(film('legraises', alternate(STAND, highKnee, 3), FRONT, easy), 0);
      expectReps(film('legraises', alternate(STAND, tuckJump, 3), FRONT, easy), 0);
      expectReps(film('legraises', [...fidgeting], FRONT, easy), 0);
    }
  });
  it('easy (knees bent) counts head-on too; hanging knee raises still need the side', () => {
    expectReps(film('legraises', reps(bent, 3), [AT_FEET], true, FLOOR_CAMS), 3);
    expectReps(film('kneeraises', reps(bent, 3), [AT_FEET], true, FLOOR_CAMS), 3);
    expect(viewNeed('legraises')).toBe('any');
    expect(viewNeed('kneeraises', true)).toBe('any');
    expect(viewNeed('kneeraises')).toBe('side');
    const hang = film('kneeraises', alternate(pullup(0), pullup(0), 1), [0], false, [CAMS[1]]);
    for (const { s, at } of hang) expect(s.wrongView, at).toBe('side');
  });
  it('still count from the side', () => {
    expectReps(film('legraises', reps((t) => lying(90 * t), 3), SIDE, false, [{ h: 10, dist: 320 }, { h: 40, dist: 300 }]), 3);
  });
});

// ---------- other phones, other people ----------

/**
 * Body proportions in cm (the default is the STAND skeleton): half shoulder and hip width, torso
 * (shoulders to hips), upper arm, forearm, thigh, shin. Generators below build each exercise from
 * these, so the same movement can be filmed on bodies of other sizes and proportions.
 */
interface Build { sh: number; hw: number; torso: number; ua: number; fa: number; th: number; sn: number }
const BASE: Build = { sh: 18, hw: 12, torso: 50, ua: 30, fa: 27, th: 44, sn: 43 };
const grow = (b: Build, k: Partial<Record<keyof Build, number>>): Build =>
  Object.fromEntries(Object.entries(b).map(([key, v]) => [key, v * (k[key as keyof Build] ?? 1)])) as unknown as Build;
const all = (k: number): Partial<Record<keyof Build, number>> => ({ sh: k, hw: k, torso: k, ua: k, fa: k, th: k, sn: k });
/** Bodies: adult, child, tall, ±20 % on legs, arms, shoulders and torso, and some mixes of these. */
const BUILDS: [string, Build][] = [
  ['adult', BASE],
  ['child', grow(BASE, all(0.7))],
  ['tall', grow(BASE, all(1.15))],
  ['long legs', grow(BASE, { th: 1.2, sn: 1.2 })],
  ['short legs', grow(BASE, { th: 0.8, sn: 0.8 })],
  ['long thighs', grow(BASE, { th: 1.2, sn: 0.9 })],
  ['short thighs', grow(BASE, { th: 0.8, sn: 1.1 })],
  ['long arms', grow(BASE, { ua: 1.2, fa: 1.2 })],
  ['short arms', grow(BASE, { ua: 0.8, fa: 0.8 })],
  ['wide shoulders', grow(BASE, { sh: 1.2 })],
  ['narrow shoulders', grow(BASE, { sh: 0.8 })],
  ['long torso', grow(BASE, { torso: 1.2 })],
  ['short torso', grow(BASE, { torso: 0.8 })],
  ['short thighs, broad shoulders', grow(BASE, { th: 0.8, sh: 1.2 })],
  ['long arms, narrow shoulders, long torso', grow(BASE, { ua: 1.2, fa: 1.2, sh: 0.8, torso: 1.2 })],
  ['short arms, broad shoulders', grow(BASE, { ua: 0.8, fa: 0.8, sh: 1.2 })],
];
/** Head and arms on a shoulder midpoint (fwd, h), torso leaning forward by `lean`; arms hanging or reaching forward. */
function topOf(b: Build, sf: number, sh: number, lean: number, armsFwd: boolean): Pick<Skel, 'nose' | 'shoulder' | 'elbow' | 'wrist'> {
  const [c, s] = [Math.cos(rad(lean)), Math.sin(rad(lean))];
  const nose: V3 = [0, sf + 0.2 * b.torso * c + 0.36 * b.torso * s, sh + 0.36 * b.torso * c - 0.2 * b.torso * s];
  const arms = armsFwd
    ? { elbow: sym(b.sh, sf + b.ua, sh - 3), wrist: sym(b.sh - 1, sf + b.ua + b.fa, sh - 5) }
    : { elbow: sym(b.sh + 2, sf, sh - b.ua), wrist: sym(b.sh + 2, sf + 3, sh - b.ua - b.fa) };
  return { nose: [nose, nose], shoulder: sym(b.sh, sf, sh), ...arms };
}
/** Squat: t = 0 standing … 1 deep (as `squat`), on build `b`. */
function squatOf(b: Build, t: number): Skel {
  const [th, ph] = [rad(100 * t), rad(35 * t)];
  const knee: V3 = [b.hw + 4 * t, b.sn * Math.sin(ph), 8 + b.sn * Math.cos(ph)];
  const hip: V3 = [b.hw, knee[1] - b.th * Math.sin(th), knee[2] + b.th * Math.cos(th)];
  const lean = 45 * t;
  const top = topOf(b, hip[1] + b.torso * Math.sin(rad(lean)), hip[2] + b.torso * Math.cos(rad(lean)), lean, t > 0.05);
  return { ...top, hip: sym(b.hw, hip[1], hip[2]), knee: sym(knee[0], knee[1], knee[2]), ankle: sym(b.hw, 0, 8) };
}
/** Push-up, head toward +fwd, forearms upright: t = 0 arms straight … 1 elbows at 80°. Body straight to the feet. */
function pushupOf(b: Build, t: number): Skel {
  const el = rad(180 - 100 * t);
  const elbow: V3 = [b.sh + 2, 0, 3 + b.fa];
  const S: V3 = [b.sh, b.ua * Math.sin(el), 3 + b.fa - b.ua * Math.cos(el)];
  const len = b.torso + b.th + b.sn;
  const A: V3 = [b.hw, S[1] - Math.sqrt(Math.max(1, len * len - (S[2] - 8) ** 2)), 8];
  const at = (k: number): [number, number] => [S[1] + ((A[1] - S[1]) * k) / len, S[2] + ((A[2] - S[2]) * k) / len];
  const [hf, hh] = at(b.torso);
  const [kf, kh] = at(b.torso + b.th);
  const nose: V3 = [0, S[1] + 0.36 * b.torso, S[2] - 4];
  return { nose: [nose, nose], shoulder: sym(b.sh, S[1], S[2]), elbow: sym(...elbow), wrist: sym(b.sh + 2, 0, 3), hip: sym(b.hw, hf, hh), knee: sym(b.hw, kf, kh), ankle: sym(b.hw, A[1], 8) };
}
/** Forearm plank, head toward +fwd: elbows under the shoulders, forearms forward, body straight. */
function plankOf(b: Build): Skel {
  const S: V3 = [b.sh, 0, 5 + b.ua];
  const len = b.torso + b.th + b.sn;
  const af = -Math.sqrt(len * len - (S[2] - 8) ** 2);
  const at = (k: number): [number, number] => [(af * k) / len, S[2] + ((8 - S[2]) * k) / len];
  const [hf, hh] = at(b.torso);
  const [kf, kh] = at(b.torso + b.th);
  const nose: V3 = [0, 0.36 * b.torso, S[2] - 2];
  return { nose: [nose, nose], shoulder: sym(b.sh, 0, S[2]), elbow: sym(b.sh + 2, 0, 5), wrist: sym(b.sh, b.fa, 4), hip: sym(b.hw, hf, hh), knee: sym(b.hw, kf, kh), ankle: sym(b.hw, af, 8) };
}
/** Jumping jack: t = 0 closed (arms down, feet hip-width) … 1 open (arms over the head, feet wide). */
function jackOf(b: Build, t: number): Skel {
  const L = b.th + b.sn;
  const hipH = 8 + L;
  const sh = hipH + b.torso;
  const a = rad(10 + 155 * t);
  const arm = (k: number): V3 => [b.sh + k * Math.sin(a), 0, sh - k * Math.cos(a)];
  const dx = 0.4 * L * t;
  const ankle: V3 = [b.hw + dx, 0, hipH - Math.sqrt(L * L - dx * dx)];
  const knee: V3 = [b.hw + (dx * b.th) / L, 0, hipH - ((hipH - ankle[2]) * b.th) / L];
  const top = topOf(b, 0, sh, 0, false);
  return { ...top, elbow: sym(...arm(b.ua)), wrist: sym(...arm(b.ua + b.fa)), hip: sym(b.hw, 0, hipH), knee: sym(...knee), ankle: sym(...ankle) };
}
/** Leg raise lying on the back, head toward +fwd: straight legs raised `deg` from the floor. */
function legRaiseOf(b: Build, deg: number): Skel {
  const [c, s] = [Math.cos(rad(deg)), Math.sin(rad(deg))];
  const nose: V3 = [0, b.torso + 0.36 * b.torso, 18];
  return {
    nose: [nose, nose], shoulder: sym(b.sh, b.torso, 12), elbow: sym(b.sh + 2, b.torso - b.ua, 6), wrist: sym(b.sh + 2, b.torso - b.ua - b.fa, 4),
    hip: sym(b.hw, 0, 12), knee: sym(b.hw, -b.th * c, 12 + b.th * s), ankle: sym(b.hw, -(b.th + b.sn) * c, 12 + (b.th + b.sn) * s),
  };
}

/** Rep timing (ms): 1.5 s still, then per rep down, bottom, up, top. */
const REP = { lead: 1500, down: 1100, bottom: 300, up: 900, top: 700 };
const REP_MS = REP.down + REP.bottom + REP.up + REP.top;
/** Movement share 0 … 1 … 0 at time `t` for `n` reps (eased), 0 after the last one; `pace` < 1 is faster, `bottom` the pause there (ms). */
function repShare(t: number, n: number, pace = 1, bottom = REP.bottom): number {
  const per = REP_MS - REP.bottom + bottom;
  const u = t - REP.lead;
  if (u < 0 || u >= n * per * pace) return 0;
  const p = (u % (per * pace)) / pace;
  const ease = (x: number) => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, x)));
  if (p < REP.down) return ease(p / REP.down);
  if (p < REP.down + bottom) return 1;
  return 1 - ease((p - REP.down - bottom) / REP.up);
}
interface Shot { exercise: string; cam: Cam; pose: (b: Build, share: number, t: number) => Skel }
interface FilmOptions {
  n?: number; // reps
  ms?: number; // or this long (holds)
  far?: number; // camera distance factor
  mirror?: boolean; // front camera
  aspect?: number; // picture width / height
  seed?: number;
  pace?: number; // < 1: faster reps
  bottom?: number; // pause at the bottom (ms)
  stalls?: boolean; // now and then 250–400 ms without a frame
  cam?: (t: number) => Partial<Cam>; // camera changes over time
  tamper?: (lm: Point[], t: number, share: number) => void; // MediaPipe errors on single frames
}
/**
 * Film `n` reps (or `ms` of a hold) of `shot` on build `b` at `fps`, with uneven frame times (±30 %),
 * a little landmark noise, the camera `far` times its distance, optionally the picture mirrored
 * (front camera) and in landscape (aspect 4:3 or 16:9 instead of square).
 */
function filmBody(shot: Shot, b: Build, fps: number, opt: FilmOptions = {}) {
  const { n = 3, far = 1, mirror = false, aspect = 1, seed = 5, pace = 1, bottom = REP.bottom } = opt;
  const total = opt.ms ?? REP.lead + n * (REP_MS - REP.bottom + bottom) * pace + 500;
  const r = rng(seed);
  let s = initialScan(shot.exercise);
  for (let t = 0; t < total; t += (1000 / fps) * (1 + 0.3 * r()) + (opt.stalls && r() > 0.9 ? 250 + 75 * r() : 0)) {
    const share = repShare(t, n, pace, bottom);
    const cam = { ...shot.cam, ...opt.cam?.(t) };
    const lm = shoot(shot.pose(b, share, t), { ...cam, dist: cam.dist * far });
    opt.tamper?.(lm, t, share);
    // x in [0, 1] of a wider picture: the same scene squeezed by the aspect ratio
    const pic = lm.map((p) => ({ ...p, x: 0.5 + ((mirror ? 1 - p.x : p.x) - 0.5) / aspect + 0.0015 * r(), y: p.y + 0.0015 * r() }));
    s = step(s, pic, t, aspect);
  }
  return s;
}
const SHOTS: Record<string, Shot> = {
  'squats side': { exercise: 'squats', cam: { yaw: 90, h: 60, dist: 300 }, pose: squatOf },
  'squats front': { exercise: 'squats', cam: { yaw: 0, h: 60, dist: 300 }, pose: squatOf },
  'push-ups side': { exercise: 'pushups', cam: { yaw: 90, h: 10, dist: 220 }, pose: pushupOf },
  'push-ups front': { exercise: 'pushups', cam: { yaw: 0, h: 10, dist: 140 }, pose: pushupOf },
  'jumping jacks': { exercise: 'jacks', cam: { yaw: 0, h: 80, dist: 320 }, pose: jackOf },
  'leg raises side': { exercise: 'legraises', cam: { yaw: 90, h: 10, dist: 300 }, pose: (b, x) => legRaiseOf(b, 90 * x) },
  'leg raises at the feet': { exercise: 'legraises', cam: { yaw: 180, h: 40, dist: 300 }, pose: (b, x) => legRaiseOf(b, 90 * x) },
};
const PLANKS: Record<string, Shot> = {
  'plank side': { exercise: 'plank', cam: { yaw: 90, h: 10, dist: 250 }, pose: plankOf },
  'plank front': { exercise: 'plank', cam: { yaw: 0, h: 10, dist: 140 }, pose: plankOf },
};

describe('other phones and people: frame rates, body sizes and proportions', () => {
  it('count every rep exactly at 10, 15 and 30 fps on every build', () => {
    const bad: string[] = [];
    for (const [name, shot] of Object.entries(SHOTS))
      for (const [who, b] of BUILDS)
        for (const fps of [10, 15, 30]) {
          const s = filmBody(shot, b, fps);
          if (s.reps !== 3) bad.push(`${name}, ${who}, ${fps} fps: ${s.reps}`);
        }
    expect(bad).toEqual([]);
  });
  it('count the same small or large in the picture, mirrored, in a 4:3, 16:9 or portrait picture, and with stalls', () => {
    const bad: string[] = [];
    for (const [name, shot] of Object.entries(SHOTS))
      for (const opt of [{ far: 0.75 }, { far: 1.6 }, { mirror: true }, { aspect: 4 / 3 }, { aspect: 16 / 9 }, { aspect: 3 / 4 }, { stalls: true }])
        for (const fps of [10, 30]) {
          const s = filmBody(shot, BASE, fps, opt);
          if (s.reps !== 3) bad.push(`${name}, ${JSON.stringify(opt)}, ${fps} fps: ${s.reps}`);
        }
    expect(bad).toEqual([]);
  });
  it('time a plank on every build and frame rate', () => {
    const bad: string[] = [];
    for (const [name, shot] of Object.entries(PLANKS))
      for (const [who, b] of BUILDS)
        for (const fps of [10, 15, 30]) {
          const s = filmBody(shot, b, fps, { ms: 8000 });
          const sec = scanAmount(s);
          if (sec < 7 || sec > 8) bad.push(`${name}, ${who}, ${fps} fps: ${sec} s`);
        }
    expect(bad).toEqual([]);
  });
});

describe('one squat is one rep: a rep ends only when the body is back up', () => {
  const FPS = [10, 15, 30];
  const near = [11, 13, 15, 23, 25, 27]; // seen from yaw 90: the left side is the near one
  const far = [12, 14, 16, 24, 26, 28];
  const PER = REP_MS - REP.bottom + 1500; // one rep with a 1.5 s pause at the bottom
  /** Inside the pause at the bottom, from `from` to `to` ms into it. */
  const inPause = (t: number, from: number, to: number) => {
    const p = (t - REP.lead) % PER;
    return t > REP.lead && t < REP.lead + 3 * PER && p > REP.down + from && p < REP.down + to;
  };
  /** From the side: for 400 ms at the bottom MediaPipe takes the hidden leg (or arm) and guesses it straight. */
  const farLimbStraight = (joint: number, a: number, b: number) => (lm: Point[], t: number) => {
    far.forEach((i) => (lm[i].visibility = 0.8));
    if (!inPause(t, 300, 700)) return;
    far.forEach((i) => (lm[i].visibility = 1));
    near.forEach((i) => (lm[i].visibility = 0.7));
    lm[joint] = { ...lm[joint], x: (lm[a].x + lm[b].x) / 2, y: (lm[a].y + lm[b].y) / 2 };
  };
  /** Head-on: for 600 ms at the bottom the shoulder points come close together, or the hips are guessed too high. */
  const atBottom = (f: (lm: Point[]) => void) => (lm: Point[], t: number) => inPause(t, 300, 900) && f(lm);
  const narrow = atBottom((lm) => {
    const c = (lm[11].x + lm[12].x) / 2;
    lm[11].x = c + 0.5 * (lm[11].x - c);
    lm[12].x = c + 0.5 * (lm[12].x - c);
  });
  const hipsHigh = atBottom((lm) => {
    lm[23].y -= 0.16;
    lm[24].y -= 0.16;
  });

  it('counts each squat once with a glitch at the bottom (hidden leg, narrow shoulders, hips too high)', () => {
    for (const fps of FPS) {
      const opt = { bottom: 1500 };
      expect(filmBody({ ...SHOTS['squats side'] }, BASE, fps, { ...opt, tamper: farLimbStraight(26, 24, 28) }).reps, `side ${fps}`).toBe(3);
      expect(filmBody(SHOTS['squats front'], BASE, fps, { ...opt, tamper: narrow }).reps, `narrow ${fps}`).toBe(3);
      expect(filmBody(SHOTS['squats front'], BASE, fps, { ...opt, tamper: hipsHigh }).reps, `hips ${fps}`).toBe(3);
    }
  });
  it('counts each push-up once when the hidden arm is guessed straight at the bottom', () => {
    for (const fps of FPS) expect(filmBody(SHOTS['push-ups side'], BASE, fps, { bottom: 1500, tamper: farLimbStraight(14, 12, 16) }).reps, `${fps} fps`).toBe(3);
  });
  it('counts each jump squat once when an ankle point jumps up at the bottom', () => {
    const jump: Shot = { exercise: 'jumpsquats', cam: { yaw: 90, h: 60, dist: 300 }, pose: (b, x) => (x >= 0 ? squatOf(b, x) : squatOf(b, 0)) };
    // the jump: after each squat the whole body leaves the floor by 15 cm for 200 ms
    const lift = (sk: Skel, cm: number): Skel => Object.fromEntries(Object.entries(sk).map(([k, v]) => [k, v.map(([a, f, h]) => [a, f, h + cm])])) as unknown as Skel;
    const per = REP_MS - REP.bottom + 1500;
    jump.pose = (b, x, t) => {
      const p = (t - REP.lead) % per;
      const air = t > REP.lead && t < REP.lead + 3 * per && p > REP.down + 1500 + REP.up && p < REP.down + 1500 + REP.up + 200;
      return air ? lift(squatOf(b, 0), 15) : squatOf(b, x);
    };
    const ankleUp = atBottom((lm: Point[]) => {
      lm[27].y -= 0.08;
      lm[28].y -= 0.08;
    });
    for (const fps of FPS) {
      expect(filmBody(jump, BASE, fps, { bottom: 1500 }).reps, `${fps} fps`).toBe(3);
      expect(filmBody(jump, BASE, fps, { bottom: 1500, tamper: ankleUp }).reps, `glitch, ${fps} fps`).toBe(3);
    }
  });
  it('counts slow squats with a long pause and shaking around the depth limit at the bottom', () => {
    // at the bottom the hips bob between share 0.75 and 1 every 0.25 s
    const bob = (shot: Shot): Shot => ({ ...shot, pose: (b, x, t) => shot.pose(b, x < 1 ? x : 0.875 + 0.125 * Math.sin(t / 40), t) });
    for (const fps of FPS)
      for (const name of ['squats side', 'squats front']) {
        expect(filmBody(SHOTS[name], BASE, fps, { bottom: 3000, pace: 2 }).reps, `${name} slow ${fps}`).toBe(3);
        expect(filmBody(bob(SHOTS[name]), BASE, fps, { bottom: 2000 }).reps, `${name} bobbing ${fps}`).toBe(3);
      }
  });
  it('counts on when the view flickers at the bottom, and never counts a view change as a rep', () => {
    const per = REP_MS - REP.bottom + 1500;
    // the body is judged from the side for a moment at the bottom of every squat (head turned, arms forward)
    const flicker = (ms: number) => (t: number) => {
      const p = (t - REP.lead) % per;
      return t > REP.lead && p > REP.down + 500 && p < REP.down + 500 + ms ? { yaw: 80 } : {};
    };
    for (const fps of FPS) {
      expect(filmBody(SHOTS['squats front'], BASE, fps, { bottom: 1500, cam: flicker(200) }).reps, `short ${fps}`).toBe(3);
      // a long switch starts the view over: that squat may be lost, but none counts twice
      const long = filmBody(SHOTS['squats front'], BASE, fps, { bottom: 1500, cam: flicker(900) }).reps;
      expect(long, `long ${fps}`).toBeLessThanOrEqual(3);
    }
  });
  it('does not count the first squat twice when the scan starts at the bottom', () => {
    // already squatting when the camera starts (nothing learned yet), then two more squats
    const late: Shot = { ...SHOTS['squats front'], pose: (b, x, t) => squatOf(b, t < 1000 ? 1 : t < 1900 ? 1 - (t - 1000) / 900 : x) };
    for (const fps of FPS) for (const name of ['squats front', 'squats side']) expect(filmBody({ ...late, cam: SHOTS[name].cam }, BASE, fps, { n: 2 }).reps, `${name} ${fps}`).toBeLessThanOrEqual(2);
  });
  it('does not count when single leg points jump at the bottom (held back by the smoothing)', () => {
    const jumpy = (lm: Point[], t: number, share: number) => {
      if (share < 1 || Math.floor(t / 100) % 3) return;
      lm[25].y -= 0.2;
      lm[26].y -= 0.2;
    };
    for (const fps of FPS) for (const name of ['squats side', 'squats front']) expect(filmBody(SHOTS[name], BASE, fps, { bottom: 1500, tamper: jumpy }).reps, `${name} ${fps}`).toBe(3);
  });
  it('counts squats after the player starts near the phone and walks back before the first one', () => {
    // 1.8 m away at the start, 3.2 m by the first squat (the body looks smaller); then squats without a pause
    const back = (t: number) => ({ dist: 180 + 140 * Math.min(1, t / 1200) });
    for (const fps of FPS)
      for (const name of ['squats front', 'squats side']) expect(filmBody(SHOTS[name], BASE, fps, { cam: back }).reps, `${name} ${fps}`).toBe(3);
  });
  it('counts a slow squat with a long glitch at the bottom that lasts until standing up', () => {
    // 2 s at the bottom; from 0.3 s into it until the player is back up, a measure says "up" (1.7 s and more)
    const per = REP_MS - REP.bottom + 2000;
    const long = (f: (lm: Point[]) => void) => (lm: Point[], t: number) => {
      const p = (t - REP.lead) % per;
      if (t > REP.lead && t < REP.lead + 3 * per && p > REP.down + 300 && p < REP.down + 2000 + REP.up) f(lm);
    };
    const narrowLong = long((lm) => {
      const c = (lm[11].x + lm[12].x) / 2;
      lm[11].x = c + 0.5 * (lm[11].x - c);
      lm[12].x = c + 0.5 * (lm[12].x - c);
    });
    const kneeStraight = long((lm) => {
      for (const [k, h, a] of [[25, 23, 27], [26, 24, 28]]) lm[k] = { ...lm[k], x: (lm[h].x + lm[a].x) / 2, y: (lm[h].y + lm[a].y) / 2 };
    });
    for (const fps of FPS) {
      expect(filmBody(SHOTS['squats front'], BASE, fps, { bottom: 2000, tamper: narrowLong }).reps, `front ${fps}`).toBe(3);
      expect(filmBody(SHOTS['squats side'], BASE, fps, { bottom: 2000, tamper: kneeStraight }).reps, `side ${fps}`).toBe(3);
    }
  });
  it('does not get stuck when the rise is never seen: the next reps count', () => {
    // after the first squat the player stands up while stepping far back (the body looks half as big)
    const away = (t: number) => ({ dist: 300 * (1 + Math.min(1, Math.max(0, (t - REP.lead - REP.down - REP.bottom) / REP.up))) });
    // that squat may be lost (the wait ends when the next one goes down), the next ones count
    for (const fps of FPS)
      for (const name of ['squats front', 'squats side']) {
        const reps = filmBody(SHOTS[name], BASE, fps, { n: 3, cam: away }).reps;
        expect(reps, `${name} ${fps} fps`).toBeGreaterThanOrEqual(2);
        expect(reps, `${name} ${fps} fps`).toBeLessThanOrEqual(3);
      }
  });
});
