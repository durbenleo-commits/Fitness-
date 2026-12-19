// Tiny sound effects for the camera scanner, synthesised with the Web Audio API (no audio files).
let ctx: AudioContext | null = null;

function context(): AudioContext | null {
  if (ctx) return ctx;
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    ctx = new Ctor();
  } catch {
    ctx = null;
  }
  return ctx;
}

/** Call from a user tap (opening or starting the scanner): Android WebView only starts audio after a gesture. */
export function unlockSound(): void {
  const c = context();
  if (c && c.state === 'suspended') void c.resume().catch(() => undefined);
}

function tone(freq: number, startOffset: number, dur: number, vol: number): void {
  const c = context();
  if (!c) return;
  if (c.state === 'suspended') void c.resume().catch(() => undefined);
  const t0 = c.currentTime + startOffset;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = 'sine';
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(c.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

/** A counted rep: short blip. */
export const playRep = () => tone(880, 0, 0.08, 0.18);
/** Goal reached / done: bright three-note chime. */
export const playGoal = () => {
  tone(784, 0, 0.16, 0.2);
  tone(988, 0.12, 0.16, 0.2);
  tone(1319, 0.24, 0.3, 0.2);
};
/** Next pose of the stretch routine: soft blip. */
export const playPose = () => tone(660, 0, 0.14, 0.12);
/** Every full 10 seconds of a hold. */
export const playTick = () => tone(1000, 0, 0.05, 0.08);
