import { describe, expect, it } from 'vitest';
import { cameraTurn, debounceQuarter, initialTurnState, inverseQuarter, rollQuarter, rotateLandmarks, stepRoll, type Quarter } from './orientation';

const G = 9.81;
/** Gravity reading (accelerationIncludingGravity) for a phone standing upright, rolled counterclockwise by `deg`. */
const rolled = (deg: number, tiltBack = 0) => {
  const r = (deg * Math.PI) / 180;
  const t = (tiltBack * Math.PI) / 180;
  return [G * Math.cos(t) * Math.sin(r), G * Math.cos(t) * Math.cos(r), G * Math.sin(t)] as const;
};

describe('rotateLandmarks', () => {
  const pts = [
    { x: 0.5, y: 0, visibility: 0.9 }, // top centre
    { x: 0.2, y: 0.7 },
  ];

  it('turns clockwise by quarter turns and swaps the aspect on 90° and 270°', () => {
    const cw = rotateLandmarks(pts, 1, 4 / 3);
    expect(cw.lm[0]).toEqual({ x: 1, y: 0.5, visibility: 0.9 }); // top goes to the right
    expect(cw.aspect).toBeCloseTo(3 / 4);
    const half = rotateLandmarks(pts, 2, 4 / 3);
    expect(half.lm[0]).toEqual({ x: 0.5, y: 1, visibility: 0.9 });
    expect(half.aspect).toBeCloseTo(4 / 3);
    const ccw = rotateLandmarks(pts, 3, 4 / 3);
    expect(ccw.lm[0]).toEqual({ x: 0, y: 0.5, visibility: 0.9 }); // top goes to the left
    expect(ccw.aspect).toBeCloseTo(3 / 4);
    expect(rotateLandmarks(pts, 0, 4 / 3).lm).toBe(pts);
  });

  it('keeps distances in pixels (aspect-corrected)', () => {
    const aspect = 4 / 3;
    const d = (a: { x: number; y: number }, b: { x: number; y: number }, asp: number) => Math.hypot((a.x - b.x) * asp, a.y - b.y);
    for (const q of [1, 2, 3] as Quarter[]) {
      const r = rotateLandmarks(pts, q, aspect);
      // in units of the image height: rotated distances in units of the new height = old width
      const scale = q === 2 ? 1 : aspect;
      expect(d(r.lm[0], r.lm[1], r.aspect) * scale).toBeCloseTo(d(pts[0], pts[1], aspect));
    }
  });

  it('is undone by the inverse turn', () => {
    for (const q of [0, 1, 2, 3] as Quarter[]) {
      const there = rotateLandmarks(pts, q, 4 / 3);
      const back = rotateLandmarks(there.lm, inverseQuarter(q), there.aspect);
      back.lm.forEach((p, i) => {
        expect(p.x).toBeCloseTo(pts[i].x);
        expect(p.y).toBeCloseTo(pts[i].y);
      });
      expect(back.aspect).toBeCloseTo(4 / 3);
    }
  });
});

describe('rollQuarter', () => {
  it('finds the nearest quarter from gravity', () => {
    expect(rollQuarter(...rolled(0))).toBe(0);
    expect(rollQuarter(...rolled(90))).toBe(1); // right edge up, top to the left
    expect(rollQuarter(...rolled(180))).toBe(2);
    expect(rollQuarter(...rolled(-90))).toBe(3); // left edge up, top to the right
    expect(rollQuarter(...rolled(80, 30))).toBe(1); // leaning back a bit
    expect(rollQuarter(...rolled(-100))).toBe(3);
  });

  it('does not flicker near 45°', () => {
    expect(rollQuarter(...rolled(50), 0)).toBe(0);
    expect(rollQuarter(...rolled(40), 1)).toBe(1);
    expect(rollQuarter(...rolled(59), 0)).toBe(0);
    expect(rollQuarter(...rolled(70), 0)).toBe(1);
    expect(rollQuarter(...rolled(20), 1)).toBe(0);
    expect(rollQuarter(...rolled(-50), 0)).toBe(0);
    expect(rollQuarter(...rolled(-70), 0)).toBe(3);
    expect(rollQuarter(...rolled(170), 3)).toBe(2);
  });

  it('keeps the last value while the phone lies flat or there is no reading', () => {
    expect(rollQuarter(0.5, 0.3, G, 1)).toBe(1);
    expect(rollQuarter(...rolled(90, 80), 0)).toBe(0); // nearly flat
    expect(rollQuarter(0.5, 0.3, G)).toBe(0);
    expect(rollQuarter(null, null, null, 3)).toBe(3);
    expect(rollQuarter(undefined, undefined, undefined)).toBe(0);
    expect(rollQuarter(Number.NaN, 1, 1, 2)).toBe(2);
  });
});

describe('cameraTurn', () => {
  it('turns the picture back upright for each camera', () => {
    // portrait: nothing to do
    expect(cameraTurn(0, 0, true)).toBe(0);
    expect(cameraTurn(0, 0, false)).toBe(0);
    // top to the left (CCW): the back camera sees the scene turned clockwise -> turn back
    // counterclockwise (3); the front camera's raw picture is mirrored -> clockwise (1)
    expect(cameraTurn(1, 0, false)).toBe(3);
    expect(cameraTurn(1, 0, true)).toBe(1);
    expect(cameraTurn(3, 0, false)).toBe(1);
    expect(cameraTurn(3, 0, true)).toBe(3);
    expect(cameraTurn(2, 0, true)).toBe(2);
    expect(cameraTurn(2, 0, false)).toBe(2);
  });

  it('subtracts a turned screen', () => {
    expect(cameraTurn(1, 90, true)).toBe(0);
    expect(cameraTurn(3, 270, false)).toBe(0);
    expect(cameraTurn(0, 90, true)).toBe(3);
    expect(cameraTurn(1, Number.NaN, true)).toBe(1);
  });

  it('puts a player lying sideways in a turned picture upright again', () => {
    // Front camera, phone with the top to the left: in the raw picture the player's head (world up)
    // points to the picture's left; turned by cameraTurn it points up again.
    const head = { x: 0.2, y: 0.5 };
    const feet = { x: 0.8, y: 0.5 };
    const q = cameraTurn(rollQuarter(...rolled(90)), 0, true);
    const { lm } = rotateLandmarks([head, feet], q, 4 / 3);
    expect(lm[0].y).toBeLessThan(lm[1].y);
    expect(lm[0].x).toBeCloseTo(lm[1].x);
  });
});

describe('turn debounce', () => {
  it('does not switch on a spike shorter than 500 ms', () => {
    let st = initialTurnState(0);
    st = stepRoll(st, ...rolled(90), 1000);
    st = stepRoll(st, ...rolled(90), 1300);
    st = stepRoll(st, ...rolled(0), 1400); // back before the hold time
    st = stepRoll(st, ...rolled(90), 1450);
    st = stepRoll(st, ...rolled(90), 1800); // only 350 ms since the restart
    expect(st.q).toBe(0);
  });

  it('switches once the change has held for 500 ms', () => {
    let st = initialTurnState(0);
    st = stepRoll(st, ...rolled(90), 1000);
    st = stepRoll(st, ...rolled(90), 1300);
    expect(st.q).toBe(0);
    st = stepRoll(st, ...rolled(90), 1500);
    expect(st.q).toBe(1);
  });

  it('keeps the quarter on a weak in-plane reading (share 0.4)', () => {
    const weak = [G * 0.4 * Math.sin(Math.PI / 2), 0, G * Math.sqrt(1 - 0.16)] as const; // in-plane share 0.4, rolled 90°
    expect(rollQuarter(...weak, 0)).toBe(0);
    let st = initialTurnState(0);
    for (let t = 0; t <= 3000; t += 100) st = stepRoll(st, ...weak, t);
    expect(st.q).toBe(0);
  });

  it('debounces any quarter value', () => {
    let st = debounceQuarter(initialTurnState(0), 2, 0);
    st = debounceQuarter(st, 2, 600);
    expect(st.q).toBe(2);
  });
});
