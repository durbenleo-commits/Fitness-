// Phone orientation for the camera counter. When the phone stands or lies turned (landscape)
// while the app stays in portrait, the camera picture reaches the pose model turned by 90°: the
// player lies sideways in it. These pure helpers find the turn from gravity and turn the
// landmarks back upright before they are counted. Unit-tested; Scanner.tsx feeds the sensors in.
import type { Point } from './pose';

/** Clockwise quarter turns: 0, 1 (90°), 2 (180°), 3 (270°). */
export type Quarter = 0 | 1 | 2 | 3;

const mod4 = (n: number) => (((Math.round(n) % 4) + 4) % 4) as Quarter;

/**
 * Turn normalized landmarks (x, y in [0, 1], y down) by `q` clockwise quarter turns, as if the
 * picture itself were turned. `aspect` is width / height of the picture; a 90° or 270° turn swaps
 * width and height, so the new aspect is 1 / aspect. Other point fields (visibility) are kept.
 */
export function rotateLandmarks<T extends Point>(lm: T[], q: Quarter, aspect: number): { lm: T[]; aspect: number } {
  if (q === 0) return { lm, aspect };
  const turn = (p: T): T =>
    q === 1 ? { ...p, x: 1 - p.y, y: p.x } : q === 2 ? { ...p, x: 1 - p.x, y: 1 - p.y } : { ...p, x: p.y, y: 1 - p.x };
  return { lm: lm.map(turn), aspect: q === 2 ? aspect : 1 / (aspect || 1) };
}

/** The opposite turn: rotateLandmarks(rotateLandmarks(lm, q).lm, inverseQuarter(q)) gives lm back. */
export const inverseQuarter = (q: Quarter): Quarter => mod4(4 - q);

/** Gravity is ignored while it lies mostly along the screen normal (phone lying flat, within ~20°). */
const FLAT_SHARE = 0.35;
/** Switching to another quarter needs a clearer reading: gravity share in the screen plane of at least this. */
const SWITCH_SHARE = 0.5;
/** A new quarter is only committed after it has been the target for this long without a break. */
export const TURN_HOLD_MS = 500;
/** A new quarter is only taken once the roll is more than 60° away from the current one (45° + 15°). */
const KEEP_DEG = 60;

/**
 * The device's roll in quarter turns counterclockwise (as seen from the front), from
 * DeviceMotionEvent.accelerationIncludingGravity in device axes (x to the right of the screen,
 * y up along the screen, z out of the screen; at rest the axis pointing up reads +9.8):
 * upright portrait 0, turned so the right edge is up (top to the left) 1, upside down 2, top to the
 * right 3. With hysteresis: `prev` is kept until the roll is clearly nearer another quarter (more
 * than 60° away from `prev`), and kept as well while the phone lies nearly flat or the reading is
 * missing (then 0 if there is no `prev`).
 */
export function rollQuarter(x: number | null | undefined, y: number | null | undefined, z: number | null | undefined, prev?: Quarter): Quarter {
  const fallback = prev ?? 0;
  if (x == null || y == null || !Number.isFinite(x) || !Number.isFinite(y)) return fallback;
  const inPlane = Math.hypot(x, y);
  const total = Math.hypot(x, y, z ?? 0);
  if (total === 0 || inPlane < FLAT_SHARE * total) return fallback;
  const deg = (Math.atan2(x, y) * 180) / Math.PI; // 0 upright, +90 right edge up
  if (prev !== undefined) {
    const off = Math.abs((((deg - prev * 90) % 360) + 540) % 360 - 180);
    if (off <= KEEP_DEG) return prev;
  }
  const next = mod4(deg / 90);
  // Switching is stricter than keeping: a weak in-plane reading (phone nearly flat, floor thuds) only keeps.
  if (prev !== undefined && next !== prev && inPlane < SWITCH_SHARE * total) return prev;
  return next;
}

/** Debounce state: `q` is the committed quarter, `cand` the quarter waiting to be committed since `since` (ms). */
export type TurnState = { q: Quarter; cand: Quarter | null; since: number };
export const initialTurnState = (q: Quarter = 0): TurnState => ({ q, cand: null, since: 0 });

/**
 * Commit `target` only after it has been wanted continuously for `holdMs`. Any frame that wants the
 * committed quarter again (or another candidate) restarts the wait.
 */
export function debounceQuarter(state: TurnState, target: Quarter, tMs: number, holdMs = TURN_HOLD_MS): TurnState {
  if (target === state.q) return state.cand === null ? state : { q: state.q, cand: null, since: 0 };
  if (state.cand !== target) return { q: state.q, cand: target, since: tMs };
  if (tMs - state.since >= holdMs) return { q: target, cand: null, since: 0 };
  return state;
}

/** Gravity reading in, debounced roll out: rollQuarter (with its stricter switch rule) fed through debounceQuarter. */
export function stepRoll(state: TurnState, x: number | null | undefined, y: number | null | undefined, z: number | null | undefined, tMs: number): TurnState {
  return debounceQuarter(state, rollQuarter(x, y, z, state.q), tMs);
}

/**
 * How far to turn the camera picture (clockwise quarters) so the player stands upright in it.
 * `roll` is the device roll (rollQuarter), `screenAngle` is screen.orientation.angle in degrees
 * (the screen turning with the phone already turns the picture, so only the difference counts).
 * The device turned counterclockwise turns the scene clockwise on the screen; the front camera's
 * picture (as MediaPipe gets it, not the mirrored preview) is the mirror image of that, so the
 * turn back goes the other way for the two cameras.
 */
export function cameraTurn(roll: Quarter, screenAngle: number, frontCamera: boolean): Quarter {
  const net = mod4(roll - (Number.isFinite(screenAngle) ? screenAngle : 0) / 90);
  return frontCamera ? net : inverseQuarter(net);
}
