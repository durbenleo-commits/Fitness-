// Rep counting from pose landmarks (MediaPipe's 33-point body model). Pure logic,
// unit-tested with synthetic poses; the camera screen only feeds frames in.

export interface Point {
  x: number; // 0..1, image width
  y: number; // 0..1, image height (down is larger)
  visibility?: number;
}

// MediaPipe pose landmark indices
const L = { ear: 7, shoulder: 11, elbow: 13, wrist: 15, hip: 23, knee: 25, ankle: 27, heel: 29, toe: 31 };
const R = { ear: 8, shoulder: 12, elbow: 14, wrist: 16, hip: 24, knee: 26, ankle: 28, heel: 30, toe: 32 };
const NOSE = 0;

export type ScanKind = 'reps' | 'hold' | 'presence';

/** How the camera must see the player: from the side, from the front (facing the phone), or either. */
export type ViewNeed = 'side' | 'front' | 'any';

export interface ScanSpec {
  kind: ScanKind;
  setup: string; // where to put the phone
  cue: string; // short instruction while moving
  view?: ViewNeed; // camera view the detector needs; missing = 'any'
  easySetup?: string; // easier variant, if the phone goes somewhere else
  easyCue?: string; // easier variant
  easyView?: ViewNeed; // easier variant, if it needs another view
}

/** Exercise id for presence mode: a timer that only runs while the player is clearly in view. */
export const PRESENCE = '__presence';

export const PRESENCE_SPEC: ScanSpec = {
  kind: 'presence',
  setup: 'Stell das Handy etwa 2–3 m entfernt auf, sodass du mit Schultern und Hüfte gut zu sehen bist.',
  cue: 'Die Zeit läuft nur, solange du gut zu sehen bist.',
  view: 'any',
};

/** Push-ups and planks are recognised from the side and head-on (phone in front of the head). */
const SIDE_OR_FRONT_SETUP =
  'Stell das Handy seitlich oder vor deinen Kopf auf den Boden: seitlich etwa 1,5–2 m entfernt, vor dem Kopf etwa 1–1,5 m. Vor dem Kopf das Handy leicht erhöht hinstellen, z. B. an ein Buch gelehnt, sodass Schultern, Arme und Hände ganz im Bild sind. Gutes Licht hilft. Von der Seite ist die Erkennung am genauesten.';

/** Standing leg exercises: the hip drop is measured from the side (knee angle) or from the front (hip height). */
const LEGS_SETUP =
  'Stell das Handy seitlich oder vor dich, etwa 2–3 m entfernt und nicht höher als deine Hüfte, sodass du von Kopf bis Fuß zu sehen bist.';

/** Floor exercises lying down: the movement goes up and down, seen best from the side. */
const LYING_SIDE_SETUP =
  'Leg das Handy seitlich neben dich auf den Boden, etwa 2 m entfernt, sodass du im Liegen von der Seite ganz zu sehen bist. Nur von der Seite, nicht an Kopf oder Füße.';

/** Leg raises lying: from the side or head-on with the phone at the feet (see frontLegRaiseStep). */
const LYING_SIDE_OR_FEET_SETUP =
  'Leg das Handy seitlich oder vor deine Füße auf den Boden: seitlich etwa 2 m entfernt, vor den Füßen etwa 1,5–2 m. Vor den Füßen das Handy leicht erhöht hinstellen, z. B. an ein Buch gelehnt, sodass Schultern, Hüfte und Füße ganz im Bild sind. Von der Seite ist die Erkennung am genauesten.';

/** Exercises the camera can check, with how to set up the phone and which view the detector needs. */
export const SCANNABLE: Record<string, ScanSpec> = {
  pushups: { kind: 'reps', view: 'any', setup: SIDE_OR_FRONT_SETUP, cue: 'Runter bis die Arme gebeugt sind, dann ganz hoch.', easyCue: 'Knie am Boden lassen. Runter bis die Arme gebeugt sind, dann ganz hoch.' },
  squats: { kind: 'reps', view: 'any', setup: LEGS_SETUP, cue: 'Tief in die Hocke, dann ganz aufrichten.', easyCue: 'Halb in die Hocke, dann ganz aufrichten.' },
  lunges: { kind: 'reps', view: 'any', setup: LEGS_SETUP, cue: 'Großer Schritt, hinteres Knie Richtung Boden, zurück in den Stand.', easyCue: 'Halt dich an einer Stuhllehne fest. Hinteres Knie Richtung Boden, zurück in den Stand.' },
  jacks: { kind: 'reps', view: 'front', setup: 'Stell das Handy etwa 2–3 m vor dich, sodass du von vorne von Kopf bis Fuß zu sehen bist. Nur von vorne, nicht von der Seite.', cue: 'Arme über den Kopf und Beine auseinander, dann zurück.', easyCue: 'Ohne Sprung: ein Bein zur Seite und Arme über den Kopf, dann zurück.' },
  pullups: { kind: 'reps', view: 'any', setup: 'Stell das Handy etwa 2–3 m entfernt vor dich oder seitlich auf, sodass Stange, Kopf und Arme zu sehen sind. Bei weitem Griff ist von vorne am genauesten.', cue: 'Kinn über die Stange, dann Arme ganz strecken.', easySetup: 'Stell das Handy seitlich auf, etwa 2 m entfernt, sodass du unter der Stange von der Seite ganz zu sehen bist. Nur von der Seite.', easyCue: 'Schräg unter der Stange: Brust zur Stange ziehen, dann Arme ganz strecken.', easyView: 'side' },
  plank: { kind: 'hold', view: 'any', setup: SIDE_OR_FRONT_SETUP, cue: 'Körper gerade halten. Die Zeit läuft nur, solange die Haltung stimmt.', easyCue: 'Auf Unterarmen und Knien: Schultern, Hüfte und Knie in einer Linie. Die Zeit läuft nur in der Haltung.' },
  wallsit: { kind: 'hold', view: 'any', setup: LEGS_SETUP, cue: 'Knie etwa im rechten Winkel halten. Die Zeit läuft nur in der Haltung.', easyCue: 'Knie leicht gebeugt halten, höher als im rechten Winkel. Die Zeit läuft nur in der Haltung.' },
  situps: { kind: 'reps', view: 'side', setup: 'Leg das Handy seitlich neben dich auf den Boden, etwa 2 m entfernt, sodass du im Liegen von der Seite ganz zu sehen bist. Nur von der Seite, nicht an Kopf oder Füße.', cue: 'Oberkörper aufrichten, dann wieder ablegen.', easyCue: 'Oberkörper halb aufrichten, dann wieder ablegen.' },
  curls: { kind: 'reps', view: 'any', setup: 'Stell das Handy etwa 2 m entfernt seitlich oder vor dich, sodass Oberkörper, Arme und Hüfte zu sehen sind.', cue: 'Ellbogen am Körper, Hantel ganz hoch, dann Arm ganz strecken. Gezählt werden die Wiederholungen eines Arms.' },
  press: { kind: 'reps', view: 'any', setup: 'Stell das Handy etwa 2 m entfernt vor dich oder seitlich auf, sodass Kopf und ausgestreckte Arme zu sehen sind.', cue: 'Hanteln über den Kopf drücken, dann bis unter die Schultern senken.' },
  rows: { kind: 'reps', view: 'side', setup: 'Stell das Handy etwa 2 m entfernt seitlich auf, sodass Oberkörper und Arme von der Seite zu sehen sind. Nur von der Seite, nicht von vorne.', cue: 'Band zum Bauch ziehen, dann Arme ganz strecken.' },
  swings: { kind: 'reps', view: 'any', setup: 'Stell das Handy etwa 2–3 m entfernt seitlich oder vor dich, sodass du von Kopf bis Fuß zu sehen bist.', cue: 'Kugel bis auf Schulterhöhe schwingen, dann zwischen die Beine zurück.' },
  burpees: { kind: 'reps', view: 'any', setup: 'Stell das Handy etwa 2–3 m entfernt seitlich oder vor dich, sodass du von Kopf bis Fuß zu sehen bist, auch im Liegestütz.', cue: 'Runter in den Liegestütz, dann ganz aufrichten.', easyCue: 'Ohne Sprung: Beine nacheinander in den Liegestütz setzen, dann ganz aufrichten.' },
  stretch: { kind: 'hold', view: 'any', setup: 'Stell das Handy etwa 2–3 m entfernt schräg vor dich, sodass du von Kopf bis Fuß zu sehen bist. Bei den Seitneigungen schaust du zur Kamera, bei der Ausfallschritt-Dehnung stehst du seitlich.', cue: 'Halte jede Dehnung 30 Sekunden. Die Zeit läuft nur, solange die Haltung stimmt.', easyCue: 'Sanft dehnen, nicht so tief: halte jede Dehnung 30 Sekunden. Die Zeit läuft nur, solange die Haltung stimmt.' },
  mountain: { kind: 'reps', view: 'side', setup: 'Stell das Handy seitlich auf den Boden, etwa 2 m entfernt, sodass du von der Seite ganz zu sehen bist. Nur von der Seite, nicht vor deinen Kopf.', cue: 'Im Liegestütz abwechselnd ein Knie zur Brust ziehen.', easyCue: 'Im Liegestütz langsam abwechselnd ein Knie zur Brust ziehen.' },
  // ---- calisthenics ----
  dips: { kind: 'reps', view: 'side', setup: 'Stell das Handy seitlich auf, etwa 2 m entfernt, sodass du von der Seite mit Armen und Hüfte zu sehen bist. Nur von der Seite, nicht von vorne.', cue: 'Runter, bis die Oberarme etwa waagerecht sind, dann Arme ganz strecken.', easyCue: 'Hände hinter dir auf einem Stuhl, Füße nah: runter, bis die Arme gebeugt sind, dann ganz strecken.' },
  pike: { kind: 'reps', view: 'side', setup: 'Stell das Handy seitlich auf den Boden, etwa 2 m entfernt, sodass du von der Seite ganz zu sehen bist. Nur von der Seite, nicht vor deinen Kopf.', cue: 'Hüfte hoch wie ein umgedrehtes V. Kopf Richtung Boden, dann Arme ganz strecken.', easyCue: 'Hüfte nur leicht anheben. Kopf Richtung Boden, dann Arme ganz strecken.' },
  diamond: { kind: 'reps', view: 'any', setup: `${SIDE_OR_FRONT_SETUP} Von vorne prüft die App auch, ob die Hände eng zusammen sind.`, cue: 'Hände unter der Brust zu einer Raute. Runter bis die Arme gebeugt sind, dann ganz hoch.', easyCue: 'Knie am Boden, Hände zu einer Raute. Runter bis die Arme gebeugt sind, dann ganz hoch.' },
  bridge: { kind: 'reps', view: 'side', setup: LYING_SIDE_SETUP, cue: 'Auf dem Rücken, Knie gebeugt: Hüfte hoch, bis Schultern, Hüfte und Knie eine Linie bilden, dann ablegen.', easyCue: 'Auf dem Rücken, Knie gebeugt: Hüfte halb hoch, dann ablegen.' },
  legraises: { kind: 'reps', view: 'any', setup: LYING_SIDE_OR_FEET_SETUP, cue: 'Auf dem Rücken: gestreckte Beine bis senkrecht heben, dann langsam fast ablegen.', easyCue: 'Auf dem Rücken: Knie gebeugt zur Brust heben, Füße vom Boden, dann wieder absenken.' },
  hollow: { kind: 'hold', view: 'side', setup: LYING_SIDE_SETUP, cue: 'Auf dem Rücken: Schultern und gestreckte Beine knapp über dem Boden halten. Die Zeit läuft nur in der Haltung.', easyCue: 'Auf dem Rücken: Schultern anheben, Knie gebeugt in der Luft halten. Die Zeit läuft nur in der Haltung.' },
  sideplank: { kind: 'hold', view: 'front', setup: 'Leg das Handy etwa 2 m vor dich auf den Boden, sodass du im Seitstütz mit Brust oder Rücken zur Kamera ganz zu sehen bist. Nur von vorne, nicht an Kopf oder Füße.', cue: 'Auf einem Unterarm, Körper gerade von Kopf bis Fuß. Die Zeit läuft nur in der Haltung.', easyCue: 'Auf Unterarm und Knien, Schultern, Hüfte und Knie in einer Linie. Die Zeit läuft nur in der Haltung.' },
  superman: { kind: 'hold', view: 'side', setup: LYING_SIDE_SETUP, cue: 'Auf dem Bauch: Arme gestreckt nach vorn, Brust und Beine anheben. Die Zeit läuft nur in der Haltung.', easyCue: 'Auf dem Bauch: nur die gestreckten Arme anheben, Beine bleiben liegen. Die Zeit läuft nur in der Haltung.' },
  splitsquat: { kind: 'reps', view: 'side', setup: 'Stell das Handy seitlich auf, etwa 2–3 m entfernt und nicht höher als deine Hüfte, sodass du von Kopf bis Fuß zu sehen bist. Nur von der Seite, nicht von vorne.', cue: 'Hinterer Fuß auf einer Bank oder einem Stuhl. Vorderes Knie beugen, bis der Oberschenkel waagerecht ist, dann hoch. Bein nach der Hälfte wechseln.', easyCue: 'Beide Füße am Boden, Schrittstellung. Hinteres Knie Richtung Boden, dann hoch. Bein nach der Hälfte wechseln.' },
  pistol: { kind: 'reps', view: 'any', setup: LEGS_SETUP, cue: 'Auf einem Bein ganz tief in die Hocke, anderes Bein gestreckt nach vorn, dann hoch. Bein nach der Hälfte wechseln.', easyCue: 'Auf einem Bein langsam auf einen Stuhl setzen, anderes Bein nach vorn, dann wieder hoch. Bein nach der Hälfte wechseln.' },
  jumpsquats: { kind: 'reps', view: 'any', setup: LEGS_SETUP, cue: 'In die Hocke, dann hoch abspringen. Gezählt wird erst der Sprung.', easyCue: 'Schnell halb in die Hocke und ganz aufrichten, ohne Sprung.' },
  handstand: { kind: 'hold', view: 'side', setup: 'Stell das Handy seitlich auf, etwa 2–3 m entfernt, sodass du an der Wand von Händen bis Füßen zu sehen bist. Nur von der Seite, nicht von vorne.', cue: 'Handstand an der Wand, Arme gestreckt. Die Zeit läuft nur in der Haltung.', easyCue: 'Füße auf einem Stuhl, Hände am Boden, Hüfte hoch über den Schultern. Die Zeit läuft nur in der Haltung.' },
  chinups: { kind: 'reps', view: 'any', setup: 'Stell das Handy etwa 2–3 m entfernt vor dich oder seitlich auf, sodass Stange, Kopf und Arme zu sehen sind.', cue: 'Handflächen zu dir. Kinn über die Stange, dann Arme ganz strecken.', easySetup: 'Stell das Handy seitlich auf, etwa 2 m entfernt, sodass du unter der Stange von der Seite ganz zu sehen bist. Nur von der Seite.', easyCue: 'Schräg unter der Stange, Handflächen zu dir: Brust zur Stange ziehen, dann Arme ganz strecken.', easyView: 'side' },
  kneeraises: { kind: 'reps', view: 'side', setup: 'Stell das Handy seitlich auf, etwa 2–3 m entfernt, sodass du an der Stange von Händen bis Füßen zu sehen bist. Nur von der Seite, nicht von vorne.', cue: 'An der Stange hängen, beide Knie bis über die Hüfte ziehen, dann Beine ganz strecken.', easySetup: LYING_SIDE_OR_FEET_SETUP, easyView: 'any', easyCue: 'Auf dem Rücken: Knie gebeugt zur Brust heben, Füße vom Boden, dann wieder absenken.' },
  lsit: { kind: 'hold', view: 'side', setup: 'Stell das Handy seitlich auf den Boden, etwa 2 m entfernt, sodass du im Sitzen von der Seite ganz zu sehen bist. Nur von der Seite, nicht von vorne.', cue: 'Hände neben der Hüfte, Arme gestreckt, Po und gestreckte Beine vom Boden heben. Die Zeit läuft nur in der Haltung.', easyCue: 'Hände neben der Hüfte, Arme gestreckt, Po und Füße vom Boden heben, Knie angezogen. Die Zeit läuft nur in der Haltung.' },
  calves: { kind: 'reps', view: 'side', setup: 'Stell das Handy seitlich auf den Boden, etwa 2 m entfernt, sodass du von der Seite ganz und die Füße gut zu sehen sind. Nur von der Seite, nicht von vorne.', cue: 'Beine gestreckt, ganz auf die Zehenspitzen, dann Fersen ganz absenken.', easyCue: 'Mit einer Hand an der Wand halten. Auf die Zehenspitzen, dann Fersen ganz absenken.' },
};

export const isScannable = (exerciseId: string | undefined) => !!exerciseId && exerciseId in SCANNABLE;

/** Setup, cue and needed view for an exercise (or presence mode), with the easier variant's values when asked. */
export function scanSpec(exerciseId: string, easy = false): ScanSpec | undefined {
  const spec = exerciseId === PRESENCE ? PRESENCE_SPEC : SCANNABLE[exerciseId];
  if (!spec || !easy) return spec;
  return { ...spec, setup: spec.easySetup ?? spec.setup, cue: spec.easyCue ?? spec.cue, view: spec.easyView ?? spec.view };
}

/** The camera view an exercise needs ('any' when either works). */
export const viewNeed = (exerciseId: string, easy = false): ViewNeed => scanSpec(exerciseId, easy)?.view ?? 'any';

// ---------- geometry ----------

/** Angle at b (degrees) in a, b, c. `aspect` = width / height of the image. */
export function angle(a: Point, b: Point, c: Point, aspect = 1): number {
  const v1 = { x: (a.x - b.x) * aspect, y: a.y - b.y };
  const v2 = { x: (c.x - b.x) * aspect, y: c.y - b.y };
  const dot = v1.x * v2.x + v1.y * v2.y;
  const len = Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y);
  if (len === 0) return 180;
  return (Math.acos(Math.max(-1, Math.min(1, dot / len))) * 180) / Math.PI;
}

/** Tilt of the line a→b from horizontal, 0 = lying flat, 90 = upright. */
function tilt(a: Point, b: Point, aspect: number): number {
  const dx = Math.abs(a.x - b.x) * aspect;
  const dy = Math.abs(a.y - b.y);
  return (Math.atan2(dy, dx) * 180) / Math.PI;
}

const vis = (p: Point | undefined) => (p ? (p.visibility ?? 1) : 0);

/** The body side the camera sees better. */
function side(lm: Point[]) {
  const score = (s: typeof L) => vis(lm[s.shoulder]) + vis(lm[s.elbow]) + vis(lm[s.hip]) + vis(lm[s.knee]) + vis(lm[s.ankle]);
  return score(L) >= score(R) ? L : R;
}

const visible = (lm: Point[], idx: number[]) => idx.every((i) => vis(lm[i]) > 0.5);

/** Distance in image-height units (x is scaled by the aspect ratio). */
const dist = (a: Point, b: Point, aspect: number) => Math.hypot((a.x - b.x) * aspect, a.y - b.y);
const mid = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

// ---------- what the camera sees ----------

/** German names of body parts, in head-to-feet order, for "… nicht zu sehen" hints. */
const PART_NAMES: [number[], string][] = [
  [[NOSE, L.ear, R.ear], 'Kopf'],
  [[L.shoulder, R.shoulder], 'Schultern'],
  [[L.elbow, R.elbow], 'Ellbogen'],
  [[L.wrist, R.wrist], 'Handgelenke'],
  [[L.hip, R.hip], 'Hüfte'],
  [[L.knee, R.knee], 'Knie'],
  [[L.ankle, R.ankle, L.heel, R.heel, L.toe, R.toe], 'Füße'],
];

/** German names of the body parts among `idx` that are not clearly visible (visibility <= `min`); empty when all are seen. */
export function missingParts(lm: Point[], idx: number[], min = 0.5): string[] {
  const hidden = idx.filter((i) => vis(lm[i]) <= min);
  return PART_NAMES.filter(([ids]) => ids.some((i) => hidden.includes(i))).map(([, name]) => name);
}

/**
 * Head-on, the hips hide behind head and shoulders and MediaPipe reports them with lower
 * confidence, so frontal checks accept them from this visibility on (instead of 0.5).
 */
const HIP_VIS = 0.3;

export type BodyView = 'side' | 'front';

/**
 * Is the player seen from the side or head-on (head toward the camera, e.g. lying in a plank
 * with the phone in front of the head)? Frontal needs both shoulders clearly visible and at
 * least one sign for it, and no sign against it:
 * - nose (if seen) between the shoulders; from the side it sticks out beyond them,
 * - shoulder→hip distance (if hips seen) short compared to the shoulder width: head-on the torso
 *   points away from the camera and is foreshortened (standing upright it is about 1.3× as long;
 *   with the head low, as in a push-up, up to 2× is accepted, see below),
 * - upper arms (if elbows seen) not much longer than the shoulder width; from the side the
 *   shoulders overlap, so the shoulder width is tiny compared to the arms.
 */
export function bodyView(lm: Point[], aspect = 1): BodyView {
  const ls = lm[L.shoulder];
  const rs = lm[R.shoulder];
  if (vis(ls) <= 0.5 || vis(rs) <= 0.5) return 'side';
  const sw = dist(ls, rs, aspect);
  if (sw < 0.02) return 'side';
  let signs = 0;
  // Head low (nose at most 0.35 shoulder widths above the shoulders; standing upright about 0.6–0.75):
  // lying face down. Then a longer-looking torso is fine (see below).
  let headLow = false;
  if (vis(lm[NOSE]) > 0.5) {
    const lo = Math.min(ls.x, rs.x);
    const hi = Math.max(ls.x, rs.x);
    const margin = 0.25 * (hi - lo);
    if (lm[NOSE].x < lo - margin || lm[NOSE].x > hi + margin) return 'side';
    headLow = lm[NOSE].y > avg(ls.y, rs.y) - 0.35 * sw;
    signs++;
  }
  if (vis(lm[L.hip]) > HIP_VIS && vis(lm[R.hip]) > HIP_VIS) {
    // Up to 1.2 shoulder widths, with the head low up to 2: long arms hold the shoulders high at the
    // top of a push-up and the phone looks down along a long torso (narrow shoulders: about 1.25).
    if (dist(mid(ls, rs), mid(lm[L.hip], lm[R.hip]), aspect) > (headLow ? 2 : 1.2) * sw) return 'side';
    signs++;
  }
  if (visible(lm, [L.elbow, R.elbow])) {
    if ((dist(ls, lm[L.elbow], aspect) + dist(rs, lm[R.elbow], aspect)) / 2 > 1.5 * sw) return 'side';
    signs++;
  }
  return signs > 0 ? 'front' : 'side';
}

/** Frontal parts that are missing: arms at the usual threshold, hips at the lower HIP_VIS. */
const missingFront = (lm: Point[], arms: number[]) => [...missingParts(lm, arms), ...missingParts(lm, [L.hip, R.hip], HIP_VIS)];

/**
 * Forearm plank seen head-on (phone on the floor in front of the head), from shoulders and arms
 * only. From there the hips hide behind head and shoulders; MediaPipe still guesses them, often low
 * between the elbows near the floor, so their position says nothing about the plank (the old "hips
 * above the elbows" check made the timer never run). Sagging or piking cannot be judged head-on;
 * the side view is the precise one. Distances are in shoulder widths `sw`. The checks:
 * - shoulders roughly level (shoulder line tilted < 20°),
 * - both elbows below their shoulders (> 0.3 sw; with the phone low the upright upper arm looks
 *   short, about 0.4–0.65 sw in real recordings),
 * - forearms on the floor pointing at the camera: each wrist (if seen) not above its elbow by more
 *   than 0.2 sw and not more than 0.6 sw below it. Standing with hanging arms the wrist is about
 *   0.75 sw below the elbow,
 * Guards against standing or sitting upright in front of the phone (then the elbows are below the
 * shoulders as well, by about the same share of the shoulder width):
 * - hips, only if clearly seen (visibility > 0.5): not more than 1.0 sw below the shoulders
 *   (standing about 1.3; a head-on plank, guessed or not, about 0.3–0.7),
 * - knees, only if clearly seen: not more than 1.6 sw below the shoulders (standing about 2.5;
 *   in a plank they lie far behind, near the floor line),
 * - nose, if seen: not more than 0.5 sw above the shoulders (standing about 0.6–0.75; in a plank the
 *   head hangs about level with the shoulders, about 0.3 sw above them when looking up).
 * The knee plank (easy) looks the same head-on. That the shoulders stay still is checked by the
 * caller over time (see `plankRef`).
 */
function frontPlank(lm: Point[], aspect: number): boolean {
  const [ls, rs, le, re, lw, rw] = [lm[L.shoulder], lm[R.shoulder], lm[L.elbow], lm[R.elbow], lm[L.wrist], lm[R.wrist]];
  const sw = dist(ls, rs, aspect) || 0.0001;
  const shoulderY = avg(ls.y, rs.y);
  const level = tilt(ls, rs, aspect) < 20;
  const elbowsDown = le.y > ls.y + 0.3 * sw && re.y > rs.y + 0.3 * sw;
  const forearmsDown = ([[le, lw], [re, rw]] as const).every(([e, w]) => vis(w) <= ARM_VIS || (w.y >= e.y - 0.2 * sw && w.y <= e.y + 0.6 * sw));
  const hipsLow = visible(lm, [L.hip, R.hip]) && avg(lm[L.hip].y, lm[R.hip].y) > shoulderY + 1.0 * sw;
  const kneesLow = visible(lm, [L.knee, R.knee]) && avg(lm[L.knee].y, lm[R.knee].y) > shoulderY + 1.6 * sw;
  const headHigh = vis(lm[NOSE]) > 0.5 && lm[NOSE].y < shoulderY - 0.5 * sw;
  return level && elbowsDown && forearmsDown && !hipsLow && !kneesLow && !headHigh;
}

// ---------- landmark smoothing ----------

/**
 * Smoothed landmarks, kept between frames in the scan state, plus per landmark for how long (in
 * 30-fps frames, see FRAME_MS) the raw point has been far away from the smoothed one in a row (see smoothLandmarks).
 */
export interface LandmarkFilter {
  pts: Point[];
  jumps: number[];
}

/** A raw point further than this from its smoothed position (in body scales, see bodyScale) is a jump. */
const JUMP_SCALES = 0.6;
/** A jump is only taken over once it lasted this many 30-fps frames of time (2 frames held back at 30 fps, see smoothLandmarks). */
const JUMP_FRAMES = 3;
/** After this long without a frame, the player may really be somewhere else: no holding back. */
const JUMP_GAP_MS = 250;
/** One frame at 30 fps, the frame rate the smoothing weights are tuned for. */
const FRAME_MS = 1000 / 30;
/**
 * How many 30-fps frames the time since the last frame stands for (0.5–3). Smoothing weights and
 * learning rates are tuned per 30-fps frame; phones deliver anything from about 8 to 30 frames a
 * second, unevenly. Scaled with this (see rate), they work at the same speed per second on every phone.
 */
const frameUnits = (dtMs: number) => Math.min(3, Math.max(0.5, dtMs / FRAME_MS));
/** A per-30-fps-frame weight `k` for a frame that stands for `n` such frames. */
const rate = (k: number, n: number) => 1 - (1 - k) ** n;
/**
 * On a slower camera the jump limit grows with the frame time, but at most to this many 30-fps
 * frames (1.2 body scales at 15 fps and below): enough for fast real moves at 10–15 fps, still
 * small enough to hold back single-frame outliers there.
 */
const JUMP_CAP = 2;
/**
 * Exercises whose hands and feet move much faster than the body: in a fast jumping jack the hands
 * swing about 1 m from the hips to over the head in 2–3 frames at 15 fps, more than the usual jump
 * limit. A wrong single frame still cannot count there (it would need arms up and feet apart at
 * once, and a rep lasts at least MIN_REP_MS).
 */
const JUMP_SCALE_BY_EXERCISE: Record<string, number> = { jacks: 1.6 };

/**
 * Size of the body in the image for the smoothing: shoulder width, upper arm length or half the
 * torso (shoulders to hips, only with both hips clearly seen), whichever is largest (from the side
 * the shoulders overlap, the upper arm does not; head-on the torso is foreshortened), with a small floor.
 */
function bodyScale(lm: Point[], aspect: number): number {
  const sw = dist(lm[L.shoulder], lm[R.shoulder], aspect);
  const arm = (dist(lm[L.shoulder], lm[L.elbow], aspect) + dist(lm[R.shoulder], lm[R.elbow], aspect)) / 2;
  const torso = visible(lm, [L.hip, R.hip]) ? dist(mid(lm[L.shoulder], lm[R.shoulder]), mid(lm[L.hip], lm[R.hip]), aspect) : 0;
  return Math.max(sw, arm, 0.5 * torso, 0.03);
}

/**
 * One frame of landmark smoothing (pure; the result goes back into the scan state). MediaPipe's
 * points shake from frame to frame and now and then one lands somewhere else entirely for a single
 * frame (a wrist on the other hand, a shoulder on the head). Per landmark:
 * - an exponential average whose weight grows with the speed (like a one-euro filter): resting
 *   points are calmed down a lot, fast ones lag little. Weight 0.4 at rest, up to 0.9 when moving;
 * - scaled by the point's visibility: an unsure point (visibility <= 0.2) barely moves the average,
 *   so a guessed, hidden landmark cannot drag the smoothed one around;
 * - a jump (more than JUMP_SCALES body scales from the smoothed point) is held back: the old position
 *   stays until the raw point has been that far away for JUMP_FRAMES frames in a row, then it is
 *   taken over at once (the player really moved, or the point was lost and found again). A real
 *   push-up moves the shoulders about 0.1–0.3 body scales per frame, far below that. After a gap
 *   of JUMP_GAP_MS or more since the last frame (`dtMs`; the camera stalled) a jump is taken at once;
 * The visibility itself is averaged (half old, half new), so a flickering visibility does not
 * flip a part between "seen" and "not seen" every frame. `jumpScale` widens the jump limit for
 * exercises with very fast limbs (see JUMP_SCALE_BY_EXERCISE).
 */
export function smoothLandmarks(prev: LandmarkFilter | undefined, raw: Point[], aspect = 1, dtMs = 0, jumpScale = 1): LandmarkFilter {
  if (!raw.length) return prev ?? { pts: [], jumps: [] };
  if (!prev || prev.pts.length !== raw.length) {
    return { pts: raw.map((p) => ({ x: p.x, y: p.y, visibility: vis(p) })), jumps: raw.map(() => 0) };
  }
  const scale = bodyScale(prev.pts, aspect);
  // The weights and the jump limit are tuned for 30 fps. Slower cameras (10–20 fps are common on
  // phones) see a longer move per frame: the speed is taken per 30-fps frame, each frame gets as
  // much weight as the 30-fps frames it stands for, and the jump limit grows with the frame time
  // (up to JUMP_CAP). Else real fast moves count as jumps (frames skipped, points held back) and
  // the smoothed points lag behind the turning points of a rep, so fast reps never count.
  const frames = dtMs > 0 ? Math.min(3, Math.max(1, dtMs / FRAME_MS)) : 1;
  const jumpLimit = JUMP_SCALES * Math.min(JUMP_CAP, frames) * jumpScale;
  const pts: Point[] = [];
  const jumps: number[] = [];
  raw.forEach((r, i) => {
    const p = prev.pts[i];
    const v = vis(r);
    const visibility = 0.5 * vis(p) + 0.5 * v;
    const moved = dist(r, p, aspect) / scale;
    const d = moved / frames;
    if (moved > jumpLimit) {
      // Held back for JUMP_FRAMES 30-fps frames of time (about 0.1 s), but always for at least one
      // frame: on a slow camera (10 fps) a real move is then taken over on the 2nd frame instead of
      // the 3rd (0.2 s instead of 0.3 s late), and a single wrong frame is still held back.
      const held = prev.jumps[i] ?? 0;
      const n = held + frames;
      const take = (held > 0 && n >= JUMP_FRAMES - 1e-6) || dtMs >= JUMP_GAP_MS;
      pts.push(take ? { x: r.x, y: r.y, visibility } : { x: p.x, y: p.y, visibility });
      jumps.push(take ? 0 : n);
      return;
    }
    const trust = Math.min(1, Math.max(0.05, (v - 0.2) / 0.6));
    const a = 1 - (1 - Math.min(0.9, 0.4 + 1.5 * d) * trust) ** frames;
    pts.push({ x: p.x + a * (r.x - p.x), y: p.y + a * (r.y - p.y), visibility });
    jumps.push(0);
  });
  return { pts, jumps };
}

// ---------- push-ups head-on ----------

/**
 * What the head-on push-up counter has learned about the player at the top (straight arms), kept
 * in the scan state. Heights are image y (larger = lower in the picture):
 * - `y`: the shoulder line, `sw`: the shoulder width there (the unit of every depth), `nose`: the
 *   nose there (when seen);
 * - `t`: the last frame near the top, `seenT`: the last frame the counter could use;
 * - `hands`: both wrists at the top, only when both were clearly seen there (curl guard).
 */
export interface PushupRef {
  y: number;
  sw: number;
  nose?: number;
  t: number;
  seenT: number;
  hands?: { l: Point; r: Point };
}

/** Head-on, wrists and elbows near the floor are often reported a bit less sure than the shoulders. */
const ARM_VIS = 0.4;
/** Head-on push-ups use the wrists only as extra evidence, and only when both are this sure. */
const WRIST_SEEN = 0.6;
/**
 * Head-on push-up depths, as the drop of the shoulder line below the player's own top in learned
 * shoulder widths (see frontPushupStep): 'down' from PUSH_DOWN, or from PUSH_MIN when the nose has
 * dropped by PUSH_NOSE as well; 'up' again below PUSH_UP. Between PUSH_PARTIAL and 'down' and back
 * up is "too shallow".
 */
const PUSH_DOWN = 0.45;
const PUSH_MIN = 0.25;
const PUSH_NOSE = 0.6;
const PUSH_UP = 0.15;
const PUSH_PARTIAL = 0.25;
/** The shoulders have been lower than the top this long: the phone or the player moved, the top follows down. */
const PUSH_TOP_HOLD_MS = 4000;
/**
 * Frames the counter cannot use (the head hides the shoulders at the bottom, the model loses the
 * body for a moment) keep the rep going for this long; after a longer gap everything starts over.
 */
const PUSH_GAP_MS = 1500;
/** A frame is only used when its shoulder width is within these shares of the learned one (else the model mixed up the points). */
const PUSH_SW_MIN = 0.7;
const PUSH_SW_MAX = 1.4;

/**
 * One frame of a push-up seen head-on (phone on the floor in front of the head), on smoothed
 * landmarks. Counted from the shoulders, which every model tracks well head-on; the arms are often
 * hidden or guessed at the bottom (the head covers them, the hands lie at the picture's edge), so
 * wrists and elbows are only extra evidence when clearly seen.
 *
 * Depth = how far the shoulder line has dropped below the player's own top, in the shoulder width
 * at the top (both learned, see PushupRef). Measured on real head-on recordings, a full push-up drops
 * the shoulder line by about 0.5–0.65 shoulder widths; often the model loses the shoulders before
 * the bottom (the head moves in front of them) and only about 0.35 is seen. The head drops more and
 * stays visible: about 0.8 shoulder widths. So 'down' is a drop of PUSH_DOWN, or of PUSH_MIN with the
 * nose down by PUSH_NOSE; 'up' is back within PUSH_UP of the top, and the shoulders must really have
 * come back up (rise check, see hysteresis). A half push-up (elbows about 125°) drops the shoulders
 * by about 0.43 and the nose by about 0.43 and only sets the "too shallow" hint.
 *
 * The top follows the shoulders up at once and down only slowly while near it; after PUSH_TOP_HOLD_MS
 * lower (phone moved) it follows them down. Frames the counter cannot use (shoulders not seen, the
 * shoulder width far off the learned one, posture checks failed) change nothing, so a rep goes on
 * across a short gap at the bottom; after PUSH_GAP_MS without a usable frame everything starts over.
 *
 * Not a push-up (frame not used):
 * - shoulders tilted 25° or more;
 * - nose more than 0.5 shoulder widths above the shoulders (upright; head-on lying it is about level
 *   to 0.4 above), hips clearly seen more than 1.2 below them, knees clearly seen more than 2.0
 *   below them (standing about 1.3 and 2.5–3; on all fours or in a knee push-up the knees are about
 *   1.5 below);
 * - when both wrists are clearly seen: a wrist above its shoulder or above its elbow (hands not on
 *   the floor), a wrist moved more than 0.5 shoulder widths from where it was at the top (curls),
 *   and for diamond push-ups hands 0.6 shoulder widths or more apart. Not seen, diamond counts
 *   like a push-up.
 * Nodding moves the nose but not the shoulders, curls move the hands but not the shoulders: neither
 * counts.
 */
function frontPushupStep(state: ScanState, base: ScanState, lm: Point[], aspect: number, diamond: boolean): ScanState {
  const view: BodyView = 'front';
  const miss = missingParts(lm, [L.shoulder, R.shoulder]);
  if (miss.length) return { ...base, bodyVisible: false, inPosition: false, missing: miss, view };
  const t = base.lastT ?? 0;
  const [ls, rs, le, re, lw, rw] = [lm[L.shoulder], lm[R.shoulder], lm[L.elbow], lm[R.elbow], lm[L.wrist], lm[R.wrist]];
  const sw = dist(ls, rs, aspect) || 0.0001;
  const shoulderY = avg(ls.y, rs.y);
  const nose = vis(lm[NOSE]) > 0.5 ? lm[NOSE].y : undefined;
  const next: ScanState = { ...base, bodyVisible: true, inPosition: false, view };
  // After a long gap (or at the start) the top is learned anew from this frame; a rep in progress is lost.
  const fresh = !state.pushRef || t - state.pushRef.seenT > PUSH_GAP_MS;
  const ref = fresh ? undefined : state.pushRef;
  const scale = ref?.sw ?? sw;

  const level = tilt(ls, rs, aspect) < 25;
  const sane = !ref || (sw > PUSH_SW_MIN * ref.sw && sw < PUSH_SW_MAX * ref.sw);
  const hipsLow = visible(lm, [L.hip, R.hip]) && avg(lm[L.hip].y, lm[R.hip].y) > shoulderY + 1.2 * scale;
  const kneesLow = visible(lm, [L.knee, R.knee]) && avg(lm[L.knee].y, lm[R.knee].y) > shoulderY + 2.0 * scale;
  const headHigh = nose !== undefined && nose < shoulderY - 0.5 * scale;
  const wrists = vis(lw) > WRIST_SEEN && vis(rw) > WRIST_SEEN;
  const handsDown = !wrists || ([[ls, le, lw], [rs, re, rw]] as const).every(([s, e, w]) => w.y > s.y && (vis(e) <= ARM_VIS || w.y > e.y - 0.1 * scale));
  const narrow = !diamond || !wrists || Math.abs(lw.x - rw.x) * aspect < 0.6 * scale;
  (globalThis as any).__dbg = `lvl${+level} sane${+sane}(${(sw/scale).toFixed(2)}) hipL${+hipsLow} kneeL${+kneesLow} headH${+headHigh} hands${+handsDown} nar${+narrow} fresh${+fresh}`; // DBG
  if (!(level && sane && !hipsLow && !kneesLow && !headHigh && handsDown && narrow)) return next;

  const top: PushupRef = ref ?? { y: shoulderY, sw, nose, t, seenT: t };
  // A fresh start after a gap clears the rep in progress.
  const from: ScanState = fresh && state.pushRef ? { ...next, phase: 'unknown', track: undefined, rise: undefined, dip: undefined } : next;
  const drop = (shoulderY - top.y) / top.sw;
  const noseDrop = nose !== undefined && top.nose !== undefined ? (nose - top.nose) / top.sw : 0;
  const still = !top.hands || !wrists || (dist(lw, top.hands.l, aspect) < 0.5 * top.sw && dist(rw, top.hands.r, aspect) < 0.5 * top.sw);

  // Learn the top: up at once, down slowly while near it, and after PUSH_TOP_HOLD_MS lower all the way.
  const n = frameUnits(t - (state.lastT ?? t));
  const near = drop < PUSH_UP;
  const k = drop < 0 ? rate(0.5, n) : near || t - top.t > PUSH_TOP_HOLD_MS ? rate(0.05, n) : 0;
  const kw = near ? rate(0.2, n) : k;
  const pushRef: PushupRef = {
    y: top.y + k * (shoulderY - top.y),
    sw: top.sw + kw * (sw - top.sw),
    nose: nose === undefined ? top.nose : top.nose === undefined ? nose : top.nose + kw * (nose - top.nose),
    t: near ? t : top.t,
    seenT: t,
    hands: near ? (wrists ? { l: { x: lw.x, y: lw.y }, r: { x: rw.x, y: rw.y } } : undefined) : top.hands,
  };
  (globalThis as any).__dbg += ` drop${drop.toFixed(2)} nose${noseDrop.toFixed(2)} still${+still}`; // DBG
  if (!still) return { ...from, pushRef };
  // The nose only helps once the shoulders themselves are clearly down (nodding alone never counts).
  const depth = drop >= PUSH_MIN ? Math.max(drop, noseDrop * (PUSH_DOWN / PUSH_NOSE)) : drop;
  const v = -depth;
  // Rise check (see hysteresis): the shoulders themselves come back up.
  const counted = hysteresis({ ...from, inPosition: true, smooth: v, pushRef }, v, -PUSH_DOWN, -PUSH_UP, -shoulderY);
  return markShallow(from, counted, v, -PUSH_PARTIAL, -PUSH_UP);
}

/**
 * Leg raises lying on the back, seen head-on (phone on the floor at the feet, or at the head). The
 * hip angle cannot be measured there; instead the ankles' rise above the hips in shoulder widths
 * (see LIFT_TOP), of the lower ankle, so raising one leg only does not count. Easy (knees bent)
 * uses the ankles too: from the feet the knees hardly move up, they come toward the chest.
 * Counted relative to the player's own top (learned like frontPushupStep's); from the feet with
 * stricter thresholds (LIFT_UP_FEET), and the hips may be hidden by the raised legs for a moment
 * (HIP_HOLD_MS). Known limit: half raises before any full one are measured against themselves.
 * Upright the ankles are far below the hips (about −2.4), and the torso must be foreshortened
 * (lying, LYING_TORSO), so standing or sitting and lifting a knee never counts.
 */
function frontLegRaiseStep(state: ScanState, base: ScanState, lm: Point[], aspect: number, easy: boolean): ScanState {
  const view: BodyView = 'front';
  const t = base.lastT ?? 0;
  // From the feet, legs held up can hide the hips: the last seen hip height stands in for a while.
  const hipsSeen = !missingParts(lm, [L.hip, R.hip], HIP_VIS).length;
  const kept = !hipsSeen && state.legHip && t - state.legHip.t <= HIP_HOLD_MS ? state.legHip : undefined;
  const miss = [...missingParts(lm, [L.shoulder, R.shoulder]), ...(kept ? [] : missingParts(lm, [L.hip, R.hip], HIP_VIS)), ...missingParts(lm, [L.ankle, R.ankle])];
  if (miss.length) return { ...base, bodyVisible: false, inPosition: false, missing: miss, view };
  const sw = shoulderWidth(lm, aspect);
  const hipY = kept ? kept.y : avg(lm[L.hip].y, lm[R.hip].y);
  const legHip = kept ?? { y: hipY, t };
  const shoulderY = avg(lm[L.shoulder].y, lm[R.shoulder].y);
  const torso = Math.abs(shoulderY - hipY) / sw;
  const rise = (hipY - Math.max(lm[L.ankle].y, lm[R.ankle].y)) / sw;
  // Phone at the head: the shoulders are nearer and show clearly below the hips. Else (at the feet,
  // or too flat on the floor to tell) the stricter thresholds apply: from the feet the legs come
  // toward the camera, and a 45° raise already shows 85–90 % of the rise of a full one.
  const atHead = shoulderY - hipY > LIFT_HEAD * sw;
  const lim = easy ? LIFT_TOP.easy : atHead ? LIFT_TOP.normal : LIFT_TOP.feet;
  const upShare = easy || atHead ? LIFT_UP : LIFT_UP_FEET;
  const lying = torso < LYING_TORSO;
  const ref = state.liftTop;
  const n = frameUnits((base.lastT ?? 0) - (state.lastT ?? base.lastT ?? 0));
  // The top jumps up fast and sinks slowly, and only from frames near it (from the feet only from
  // frames that reach 'up'), so the way down and half raises do not pull it.
  const near = Math.max(0.88, upShare);
  const liftTop = !lying || rise < 0.8 * lim.min ? ref : ref === undefined ? rise : rise > ref ? ref + rate(0.3, n) * (rise - ref) : rise > near * ref ? ref + rate(0.03, n) * (rise - ref) : ref;
  const top = Math.min(lim.max, Math.max(lim.min, liftTop ?? lim.start));
  // 0 = legs at the top, 1 = lowered (like the side view's hip angle: 'down' is legs up).
  const v = 1 - rise / top;
  const next: ScanState = { ...base, bodyVisible: true, inPosition: false, view, smooth: v, liftTop, legHip };
  return lying ? hysteresis(next, v, 1 - upShare, 1 - LIFT_DOWN) : next;
}

/** Push-ups from the side: elbow angle down below 110° (about Leo's real depth), up above 150°. */
const SIDE_DOWN = 110;
const SIDE_UP = 150;
const SIDE_PARTIAL = 130;

/**
 * The "too shallow" hint for push-ups: after a top ('up'), the lowest `value` is kept in `dip`
 * while it is below `partial`; coming back above `upAbove` without having reached 'down' sets
 * `shallowT` to this frame's time (the UI shows "Zu flach" for a moment). Nothing is counted.
 * `prev` is the state before this frame, `next` after the shared counter (hysteresis).
 */
export function markShallow(prev: ScanState, next: ScanState, value: number, partial: number, upAbove: number): ScanState {
  if (next.phase !== 'up' || prev.phase !== 'up') return next.dip === undefined ? next : { ...next, dip: undefined };
  if (value > upAbove) return next.dip === undefined ? next : { ...next, dip: undefined, shallowT: next.lastT ?? 0 };
  if (value < partial) return { ...next, dip: Math.min(next.dip ?? value, value) };
  return next;
}

/**
 * Which way the player faces the camera, for any posture. Head-on and lying, `bodyView` above is
 * stricter (it is tuned for planks and push-ups); this one is used by all other exercises.
 * Measured on the horizontal shoulder width `sw` (it shrinks to almost 0 from the side, where the
 * shoulders overlap) against the shoulder→hip line `T` (in image units, aspect-corrected):
 * - upright: facing the camera sw ≈ 0.7 T, so front from sw ≥ 0.5 T (turned less than about 45°),
 *   side up to sw ≤ 0.25 T (turned more than about 70°), in between undefined (oblique);
 * - `lying` (sit-ups, mountain climbers, Australian pull-ups): lying, the torso shows its full length
 *   from the side but is foreshortened head-on, so sw/T alone calls a slightly turned body "front".
 *   Then front also needs sw ≥ 2× the horizontal part of T (turned less than about 20°), and
 *   side already from sw ≤ 0.5× that part (turned more than about 55°).
 * A nose clearly outside the shoulders means side. Undefined when shoulders or hips are not seen.
 */
export function facing(lm: Point[], aspect = 1, lying = false): BodyView | undefined {
  const ls = lm[L.shoulder];
  const rs = lm[R.shoulder];
  if (vis(ls) <= 0.5 || vis(rs) <= 0.5) return undefined;
  const lo = Math.min(ls.x, rs.x);
  const hi = Math.max(ls.x, rs.x);
  const nose = lm[NOSE];
  if (vis(nose) > 0.5 && (nose.x < lo - 0.25 * (hi - lo) || nose.x > hi + 0.25 * (hi - lo))) return 'side';
  if (vis(lm[L.hip]) <= HIP_VIS || vis(lm[R.hip]) <= HIP_VIS) return undefined;
  const sw = (hi - lo) * aspect;
  const s = mid(ls, rs);
  const h = mid(lm[L.hip], lm[R.hip]);
  const T = dist(s, h, aspect);
  const tx = Math.abs(s.x - h.x) * aspect;
  if (sw <= 0.25 * T || (lying && sw <= 0.5 * tx)) return 'side';
  if (sw >= 0.5 * T && (!lying || sw >= 2 * tx)) return 'front';
  return undefined;
}

const avg = (...v: number[]) => v.reduce((sum, x) => sum + x, 0) / v.length;
/** Shoulder width (image units, aspect-corrected); a tiny floor avoids dividing by 0. */
const shoulderWidth = (lm: Point[], aspect: number) => dist(lm[L.shoulder], lm[R.shoulder], aspect) || 0.0001;
/** Standing hip height above the ankles in shoulder widths (simulated MediaPipe proportions); only
 * used until the player's own value is known (see `standRef`). */
const STAND_HIP_SW = 2.3;

/**
 * Hip height seen from the front: vertical gap from the hips down to the mean ankle height, in
 * shoulder widths (about 2.3 standing, about half of that in a deep squat or at the bottom of a
 * lunge). It hardly depends on how high the phone is; body proportions and turning away (the
 * shoulders look narrower) change it, which is why it is compared with the player's own standing
 * value. One lifted foot (walking) moves the mean ankle by half its height only.
 */
function hipOverAnkles(lm: Point[], aspect: number, sw = shoulderWidth(lm, aspect)): number {
  return (avg(lm[L.ankle].y, lm[R.ankle].y) - avg(lm[L.hip].y, lm[R.hip].y)) / sw;
}

/** The shoulder width while standing (image units): taken at once, then followed at 20 % per standing frame. */
const learnSw = (old: number | undefined, sw: number, standing: boolean, n = 1) => (!standing ? old : old === undefined ? sw : old + rate(0.2, n) * (sw - old));

/**
 * Per leg, seen from the front: vertical drop from the hips to the knee, in that leg's 2D shin
 * length (knee to ankle). Standing ≈ 1.05 (thigh and shin are about equally long, for everyone),
 * thigh level ≈ 0, below 0 when the hips sink below the knee. The shins stay upright in a wall
 * sit and when standing, so this barely depends on turning; a high phone makes bent thighs look
 * steeper.
 */
function thighDrops(lm: Point[], aspect: number): [number, number] {
  const hipY = avg(lm[L.hip].y, lm[R.hip].y);
  const drop = (s: typeof L) => (lm[s.knee].y - hipY) / (dist(lm[s.knee], lm[s.ankle], aspect) || 0.0001);
  return [drop(L), drop(R)];
}

/**
 * The player's own standing thigh drop (see thighDrops): the highest value of the less upright
 * thigh seen on steady frames, at most 1.5. Thigh and shin are about equally long for most people
 * (about 1.05, THIGH_STAND), but some have shorter thighs (about 0.75 with long shins), and then
 * "standing" (0.85) was never reached. The limits follow the own value with a 10 % margin, but never
 * above THIGH_STAND: long thighs, or a few frames with the hips guessed too high, keep the usual
 * limits (see thighUnit).
 */
const learnThigh = (old: number | undefined, drop: number, steady: boolean) => (!steady || drop > 1.5 ? old : old === undefined || drop > old ? drop : old);
const THIGH_STAND = 1.05;
const thighUnit = (ref: number | undefined) => Math.min(THIGH_STAND, 1.1 * (ref ?? THIGH_STAND));
/** Standing: both thighs at least this share of the own standing drop (0.85 at 1.05). */
const thighStanding = (drops: number[], ref: number | undefined) => Math.min(...drops) > 0.81 * thighUnit(ref);
/** Knees bent: the more bent thigh below `share` of the own standing drop (0.67: 0.7 at 1.05). */
const thighBent = (drops: number[], ref: number | undefined, share: number) => Math.min(...drops) < share * thighUnit(ref);

const FRONT_LEG_PARTS = [L.shoulder, R.shoulder, L.hip, R.hip, L.knee, R.knee, L.ankle, R.ankle];
const FRONT_ARM_PARTS = [L.shoulder, R.shoulder, L.elbow, R.elbow, L.wrist, R.wrist];

/**
 * Curl seen from the front, per arm: how far the wrist is below its shoulder, in shoulder widths
 * (hanging ≈ 1.6, curled ≈ 0–0.3). null while the elbow is not low beside the body (more than
 * 0.4 sw below the shoulder; raising or pressing the arms is no curl).
 */
function frontCurl(lm: Point[], s: typeof L, aspect: number): number | null {
  const sw = shoulderWidth(lm, aspect);
  if (lm[s.elbow].y - lm[s.shoulder].y < 0.4 * sw) return null;
  return (lm[s.wrist].y - lm[s.shoulder].y) / sw;
}

/**
 * Burpee seen from the front: 'down' lying in the push-up position (hips at most 0.6 sw below the
 * shoulders; head-on the body is foreshortened), 'up' standing (hips more than 1.1 sw below the
 * shoulders, about 1.4 when upright), else null. Bending over with straight legs also brings the
 * shoulders down to the hips, so 'down' is refused while the knees are seen far below the hips
 * (legs upright under the body; in the push-up position they lie behind the hips).
 */
function frontBurpee(lm: Point[], aspect: number): 'down' | 'up' | null {
  const sw = shoulderWidth(lm, aspect);
  const gap = avg(lm[L.hip].y, lm[R.hip].y) - avg(lm[L.shoulder].y, lm[R.shoulder].y);
  if (gap > 1.1 * sw) return 'up';
  const legsUnder = visible(lm, [L.knee, R.knee]) && avg(lm[L.knee].y, lm[R.knee].y) - avg(lm[L.hip].y, lm[R.hip].y) > 0.7 * sw;
  return gap < 0.6 * sw && !legsUnder ? 'down' : null;
}

/** Standing hip and shoulder heights above the feet, in image units (see bodyDrop). */
export interface Stand {
  hip: number;
  shoulder: number;
}

/**
 * Did the body really go down? Compares the hip and shoulder heights above the feet (image units)
 * with the player's own standing values `stand`, learned from frames where `standing` (taken at
 * once the first time, then followed up quickly and down slowly). Real when the hips dropped by at least
 * `minShare` of their standing height and the shoulders dropped by at least 0.4× as much as the hips.
 * In a squat or lunge the shoulders drop about as much as the hips or more (the torso leans
 * forward); moving only the arms leaves the shoulders where they are, even when MediaPipe drags the
 * hip points toward the hands. Without a standing value nothing is real yet.
 */
function bodyDrop(old: Stand | undefined, hipY: number, shoulderY: number, feetY: number, standing: boolean, minShare: number, n = 1): { stand: Stand | undefined; real: boolean } {
  const hip = feetY - hipY;
  const shoulder = feetY - shoulderY;
  // Up fast (50 % per 30-fps frame), down slowly (5 %): the first frames of a descent still pass as standing.
  const follow = (o: number, v: number) => o + rate(v > o ? 0.5 : 0.05, n) * (v - o);
  const stand = !standing ? old : !old ? { hip, shoulder } : { hip: follow(old.hip, hip), shoulder: follow(old.shoulder, shoulder) };
  if (!stand || stand.hip <= 0) return { stand, real: false };
  const hipDrop = stand.hip - hip;
  return { stand, real: hipDrop >= minShare * stand.hip && stand.shoulder - shoulder >= 0.4 * hipDrop };
}

/**
 * Body height for the rise check (see hysteresis): mean height of hips and shoulders above the feet,
 * in image units. Both sides are averaged: from the side MediaPipe may swap the near and the hidden
 * leg from frame to frame, but hips and shoulders of both sides stay close together.
 */
const bodyHeight = (lm: Point[], feetY: number) => feetY - avg(lm[L.hip].y, lm[R.hip].y, lm[L.shoulder].y, lm[R.shoulder].y);

/**
 * The player's own standing value of a height measure (see hipOverAnkles), learned only from
 * frames where the player stands: it jumps up at once and follows lower values slowly.
 */
const learnStand = (old: number | undefined, raw: number, standing: boolean, n = 1) =>
  !standing ? old : old === undefined || raw > old ? raw : old + rate(0.05, n) * (raw - old);

/**
 * Exercises where the hands hold on to something (bar, bench, floor) and the body moves: dips,
 * pike push-ups, Australian pull-ups, hanging knee raises, band rows. `wrist` and `shoulder` are
 * where the near wrist and shoulder were at the last frame at the top of a rep; distances are
 * measured in `scale` (arm length, upper arm or torso length, per exercise). Moving only the arms
 * (curls, presses, waving) moves the hands instead of the body, so those reps do not count.
 */
export interface Support {
  wrist: Point;
  shoulder: Point;
  scale: number;
}

/** Take the support from a frame at the top (`top`), else keep the old one. */
const learnSupport = (old: Support | undefined, top: boolean, wrist: Point, shoulder: Point, scale: number): Support | undefined =>
  top ? { wrist: { x: wrist.x, y: wrist.y }, shoulder: { x: shoulder.x, y: shoulder.y }, scale } : old;

/** The hand is still where it held on at the top: within 0.3 scales. False before a top was seen. */
const handStill = (ref: Support | undefined, wrist: Point, aspect: number) => !!ref && dist(wrist, ref.wrist, aspect) < 0.3 * ref.scale;

/** Arm length (shoulder–elbow plus elbow–wrist) of one side. */
const armLength = (lm: Point[], s: typeof L, aspect: number) => dist(lm[s.shoulder], lm[s.elbow], aspect) + dist(lm[s.elbow], lm[s.wrist], aspect) || 0.0001;

/** Face down (prone): nose clearly below the ear in the image. Face up: clearly above. Unknown if not seen. */
function faceDir(lm: Point[], s: typeof L, aspect: number): 'down' | 'up' | undefined {
  const [n, e] = [lm[NOSE], lm[s.ear]];
  if (vis(n) <= 0.5 || vis(e) <= 0.5) return undefined;
  const d = dist(n, e, aspect);
  if (n.y - e.y > 0.4 * d && d > 0) return 'down';
  if (e.y - n.y > 0.4 * d && d > 0) return 'up';
  return undefined;
}

// ---------- counter ----------

export type Phase = 'up' | 'down' | 'unknown';

export interface ScanState {
  exerciseId: string;
  reps: number;
  holdMs: number;
  phase: Phase;
  inPosition: boolean; // for holds: the pose is correct right now
  bodyVisible: boolean;
  smooth: number | null; // smoothed main angle
  lastT: number | null;
  legs?: (RepTrack & { smooth: number | null })[]; // per-leg tracking (mountain climbers): [left, right]
  // stretch routine only: the pose to hold now (index into STRETCH_POSES) and how long it is held so far
  poseIndex?: number;
  poseName?: string;
  poseMs?: number;
  // per-arm tracking (curls seen from the front): [left, right]; reps is the higher of the two
  arms?: (RepTrack & { smooth: number | null; reps: number })[];
  // pull-ups: nose and hand height (image y) while last hanging with straight arms
  hang?: { nose: number; wrist: number };
  // push-ups and diamond push-ups: smoothed landmarks (see smoothLandmarks) and, head-on, what the
  // counter learned about the player (see PushupRef). Only kept in memory during one scan.
  lmSmooth?: LandmarkFilter;
  pushRef?: PushupRef;
  // squats and lunges seen from the front: the player's standing hip height (see hipOverAnkles);
  // from both views: standing hip and shoulder heights in image units (see bodyDrop)
  standRef?: number;
  stand?: Stand;
  // squats and lunges head-on: the shoulder width while standing, the unit of standRef (see learnSw),
  // and the player's own standing thigh drop (see learnThigh)
  swRef?: number;
  thighRef?: number;
  // forearm plank head-on: where the shoulders were (follows slowly); the time only runs while
  // the shoulders stay near it
  plankRef?: Point;
  // the shared rep counter's guards (see RepTrack; the phase itself is `phase`)
  track?: Omit<RepTrack, 'phase'>;
  // the body's own height at the top and the bottom of the current rep (see Rise, hysteresis)
  rise?: Rise;
  // the stable view (see settleView)
  viewLock?: ViewLock;
  // push-ups: the lowest value since the last top while it was clearly below it but not yet 'down',
  // and the time of the last rep that came back up without reaching 'down' (see markShallow)
  dip?: number;
  shallowT?: number;
  // jump squats: image height of the floor under the feet (mean ankle y, follows slowly; see step)
  floor?: number;
  // jumping jacks: the player's own feet spread when open, in shoulder widths (see step)
  jackOpen?: number;
  // jumping jacks: the feet spread on the last closed frame, in shoulder widths (see step)
  jackClosed?: number;
  // leg raises head-on: the player's own highest ankle rise above the hips, in shoulder widths (see step)
  liftTop?: number;
  // leg raises head-on: the last clearly seen hip height (image y) and when (see frontLegRaiseStep)
  legHip?: { y: number; t: number };
  // exercises where the hands hold on (bar, bench, floor) and the body moves: where the near wrist
  // and shoulder were at the last frame at the top (see Support)
  support?: Support;
  // UI feedback, set per frame: how the player is seen right now (the view the detector used), the
  // German names of the needed body parts that are not clearly visible (only while bodyVisible is
  // false), and the view the exercise needs while the player is clearly seen from the other one
  // ('side': "Dreh dich zur Seite", 'front': "Stell dich frontal vor die Kamera"). Nothing is counted then.
  view?: BodyView;
  missing?: string[];
  wrongView?: BodyView;
}

export const initialScan = (exerciseId: string): ScanState => ({
  exerciseId,
  reps: 0,
  holdMs: 0,
  phase: 'unknown',
  inPosition: false,
  bodyVisible: false,
  smooth: null,
  lastT: null,
  ...(exerciseId === STRETCH ? { poseIndex: 0, poseName: STRETCH_POSES[0].name, poseMs: 0 } : {}),
});

// ---------- stretch routine ----------

/** Scan id of the stretch routine (stretching, mobility, hip openers, band stretches). */
export const STRETCH = 'stretch';

/** Each pose is held this long, then the routine moves on to the next one (and loops). */
export const STRETCH_POSE_MS = 30_000;

export interface StretchPose {
  id: string;
  name: string; // German, for the UI
  hint: string; // German, short instruction
  muscles: string; // German, the main muscles this pose stretches
  needs: number[]; // landmarks that must be clearly visible
  view?: ViewNeed; // camera view the check needs; missing = 'any'
  easyHint?: string; // German, the gentler version (easy variant), if it differs
  /** null when the needed body parts are not clearly visible, else whether the pose is held (`easy`: gentler, less deep). */
  check: (lm: Point[], aspect: number, easy?: boolean) => boolean | null;
}

/** A stretch pose whose `held` test only runs once all `needs` are clearly visible. */
function stretchPose(p: Omit<StretchPose, 'check'>, held: (lm: Point[], aspect: number, easy: boolean) => boolean): StretchPose {
  return { ...p, check: (lm, aspect, easy = false) => (visible(lm, p.needs) ? held(lm, aspect, easy) : null) };
}

const kneeAngle = (lm: Point[], s: typeof L, aspect: number) => angle(lm[s.hip], lm[s.knee], lm[s.ankle], aspect);
const elbowAngle = (lm: Point[], s: typeof L, aspect: number) => angle(lm[s.shoulder], lm[s.elbow], lm[s.wrist], aspect);

/** Side bend: the wrist of `up` is above the head and the shoulder line drops by more than 12° (easy: 7°) toward the other side. */
function sideBend(id: string, name: string, hint: string, muscles: string, up: typeof L, other: typeof L): StretchPose {
  // The shoulder line tilts sideways: only seen with the chest toward the camera. From the side the
  // shoulders overlap and their line can point anywhere, so a clear side view never counts.
  return stretchPose({ id, name, hint, muscles, needs: [NOSE, L.shoulder, R.shoulder, up.wrist], view: 'front', easyHint: `${hint} Nur leicht neigen.` }, (lm, aspect, easy) => {
    const handUp = lm[up.wrist].y < lm[NOSE].y;
    // The other hand stays down (if seen): with both arms up and the phone low and at an angle,
    // perspective alone tilts the shoulder line.
    const otherDown = vis(lm[other.wrist]) <= 0.5 || lm[other.wrist].y > lm[NOSE].y;
    const towardOther = lm[other.shoulder].y > lm[up.shoulder].y; // the other shoulder is lower
    return handUp && otherDown && towardOther && tilt(lm[L.shoulder], lm[R.shoulder], aspect) > (easy ? 7 : 12) && facing(lm, aspect) !== 'side';
  });
}

/** What the stretch routine works on, per quest template id (all four use the same routine). */
export const STRETCH_FOCUS: Record<string, string> = {
  stretch: 'Dehnt: Oberschenkel, Waden, Rücken, Rumpfseiten, Schultern, Brust und Hüfte.',
  mobility: 'Mobilisiert und dehnt: Hüfte, Rücken, Rumpfseiten, Schultern, Oberschenkel und Waden.',
  hips: 'Schwerpunkt Hüfte (Ausfallschritt-Dehnung), dazu: Oberschenkel, Waden, Rücken, Rumpfseiten, Schultern und Brust.',
  bandstretch: 'Dehnt: Oberschenkel, Waden, Rücken, Rumpfseiten, Schultern, Brust und Hüfte.',
};

export const STRETCH_POSES: StretchPose[] = [
  stretchPose(
    {
      id: 'forward-fold',
      name: 'Vorbeuge',
      hint: 'Beine fast gestreckt, Hände unter die Knie.',
      muscles: 'Hintere Oberschenkel, Waden und unterer Rücken',
      needs: [L.hip, L.knee, L.ankle, R.hip, R.knee, R.ankle, L.wrist, R.wrist],
      easyHint: 'Knie leicht gebeugt, Hände nur bis zu den Oberschenkeln.',
    },
    (lm, aspect, easy) => {
      // Easy: knees may bend a little more, and the hands only need to reach the middle of the thighs.
      const minKnee = easy ? 135 : 150;
      const straight = kneeAngle(lm, L, aspect) > minKnee && kneeAngle(lm, R, aspect) > minKnee;
      const kneeY = Math.max(lm[L.knee].y, lm[R.knee].y);
      const reach = easy ? avg(Math.max(lm[L.hip].y, lm[R.hip].y), kneeY) : kneeY;
      return straight && lm[L.wrist].y > reach && lm[R.wrist].y > reach;
    },
  ),
  sideBend('side-bend-left', 'Seitneigung links', 'Zur Kamera schauen. Rechten Arm über den Kopf, Oberkörper zur linken Seite neigen.', 'Seitlicher Rumpf und Flanke (rechte Seite)', R, L),
  sideBend('side-bend-right', 'Seitneigung rechts', 'Zur Kamera schauen. Linken Arm über den Kopf, Oberkörper zur rechten Seite neigen.', 'Seitlicher Rumpf und Flanke (linke Seite)', L, R),
  stretchPose(
    {
      id: 'arms-up',
      name: 'Arme hoch',
      hint: 'Aufrecht stehen, beide Arme gestreckt nach oben.',
      muscles: 'Schultern, Brustmuskeln und Rücken',
      needs: [NOSE, L.shoulder, R.shoulder, L.elbow, R.elbow, L.wrist, R.wrist, L.hip, R.hip],
      easyHint: 'Aufrecht stehen, beide Arme nach oben, Ellbogen dürfen leicht gebeugt sein.',
    },
    (lm, aspect, easy) => {
      const s = side(lm);
      const up = lm[L.wrist].y < lm[NOSE].y && lm[R.wrist].y < lm[NOSE].y;
      const upright = tilt(lm[s.shoulder], lm[s.hip], aspect) > 60;
      const minElbow = easy ? 120 : 140;
      const straight = elbowAngle(lm, L, aspect) > minElbow && elbowAngle(lm, R, aspect) > minElbow;
      return up && upright && straight;
    },
  ),
  stretchPose(
    {
      id: 'lunge-stretch',
      name: 'Ausfallschritt-Dehnung',
      hint: 'Seitlich zur Kamera stellen. Großer Schritt nach vorn, vorderes Knie beugen, hinteres Bein gestreckt.',
      muscles: 'Hüftbeuger und Oberschenkel-Vorderseite des hinteren Beins, Wade',
      needs: [L.hip, L.knee, L.ankle, R.hip, R.knee, R.ankle],
      // Knee angles: head-on the bent front knee points at the camera and cannot be measured.
      view: 'side',
      easyHint: 'Seitlich zur Kamera stellen. Kleiner Schritt nach vorn, vorderes Knie leicht beugen, hinteres Bein fast gestreckt.',
    },
    (lm, aspect, easy) => {
      const l = kneeAngle(lm, L, aspect);
      const r = kneeAngle(lm, R, aspect);
      const [bent, straight] = easy ? [135, 140] : [120, 150];
      // A step: both feet on the floor and apart (more than 0.8 shin lengths apart, less than 0.7
      // shin lengths apart in height; seen at an angle the nearer foot looks lower), and the bent
      // leg's shin about upright (ankle more than 0.75 of its length below the knee). Standing on
      // one leg with the other knee lifted forward or the heel pulled back is no lunge stretch.
      const shin = Math.max(dist(lm[L.knee], lm[L.ankle], aspect), dist(lm[R.knee], lm[R.ankle], aspect));
      const stepped = Math.abs(lm[L.ankle].x - lm[R.ankle].x) * aspect > 0.8 * shin && Math.abs(lm[L.ankle].y - lm[R.ankle].y) < 0.7 * shin;
      const upright = (g: typeof L) => lm[g.ankle].y - lm[g.knee].y > 0.75 * dist(lm[g.knee], lm[g.ankle], aspect);
      return stepped && ((l < bent && r > straight && upright(L)) || (r < bent && l > straight && upright(R)));
    },
  ),
];

/**
 * One frame of the stretch routine: time counts only while the current pose is held. The easy
 * variant ("sanft") keeps 30 s per pose but accepts gentler, less deep poses (see STRETCH_POSES).
 */
function stretchStep(state: ScanState, lm: Point[], dt: number, aspect: number, base: ScanState, easy: boolean, view: BodyView | undefined): ScanState {
  const idx = state.poseIndex ?? 0;
  const pose = STRETCH_POSES[idx];
  const ok = pose.check(lm, aspect, easy);
  // Seen from the wrong side for this pose (and not holding it anyway): say how to turn.
  const wrong = !ok && pose.view && pose.view !== 'any' && view && view !== pose.view ? { wrongView: pose.view } : {};
  if (ok === null) return { ...base, bodyVisible: false, inPosition: false, view, missing: missingParts(lm, pose.needs), ...wrong };
  const held = ok ? dt : 0;
  const poseMs = (state.poseMs ?? 0) + held;
  const nextIdx = poseMs >= STRETCH_POSE_MS ? (idx + 1) % STRETCH_POSES.length : idx;
  return {
    ...base,
    ...wrong,
    view,
    bodyVisible: true,
    inPosition: ok,
    holdMs: state.holdMs + held,
    poseIndex: nextIdx,
    poseName: STRETCH_POSES[nextIdx].name,
    poseMs: nextIdx === idx ? poseMs : 0,
  };
}

// ---------- rep guards ----------

/**
 * One phase track: the shared rep counter's phase plus what the guards need. `downT` is when the
 * current 'down' began, `downN` how many frames were below the 'down' threshold since, and `upT`
 * the last frame clearly at the top (above the 'up' threshold), i.e. where the current rep began.
 */
export interface RepTrack {
  phase: Phase;
  downT?: number;
  downN?: number;
  upT?: number;
  /** Time of the last frame this track saw (for the frame rate, see trackStep). */
  prevT?: number;
}

/** A 'down' only counts after this many frames below the threshold (30-fps frames, see trackStep) … */
const MIN_DOWN_FRAMES = 2;
/** … and lasting at least this long (a single bad frame, or two at 30 fps, is not a rep). */
const MIN_DOWN_MS = 120;

/**
 * Shortest plausible rep in ms, per exercise (DEFAULT_REP_MS otherwise). It is measured from the
 * last frame above the 'up' threshold to the first one above it again, which is shorter than the
 * whole movement (the time spent at the top is not in it): a fast real squat of 0.7 s measures
 * about 0.45 s. Fast real reps take about: push-ups and squats 0.7–1 s, jumping jacks and calf
 * raises 0.5–0.7 s, one knee drive of a fast mountain climber about 0.4 s per leg. Jumping jacks: a hip-width landing
 * already counts as closed (see step), so of a fast 0.6 s jack only about 0.27 s lie between closed and closed. Burpees: only the plank part lies between 'up' and 'up' (crouching
 * already counts as up head-on), about 0.5–1 s. Jump squats: 'up' is the jump, and before the first
 * one only the squat itself is measured (about 0.4–0.6 s).
 */
const DEFAULT_REP_MS = 400;
const MIN_REP_MS: Record<string, number> = { jacks: 250, calves: 300, mountain: 250, burpees: 400, jumpsquats: 350 };
const minRepMs = (id: string) => MIN_REP_MS[id] ?? DEFAULT_REP_MS;

/** How long a 'down' must last: frames (30-fps frames, see trackStep) and ms. */
export interface MinDown {
  frames: number;
  ms: number;
}
/**
 * Exercises whose 'down' is naturally very short (MIN_DOWN_FRAMES / MIN_DOWN_MS otherwise): the
 * open position of a fast jumping jack lasts only about 100–150 ms, at 10–15 fps one or two
 * frames. `minRep` still keeps single bad frames from counting.
 */
const MIN_DOWN: Record<string, MinDown> = { jacks: { frames: 1, ms: 60 } };
const DEFAULT_MIN_DOWN: MinDown = { frames: MIN_DOWN_FRAMES, ms: MIN_DOWN_MS };
const minDown = (id: string) => MIN_DOWN[id] ?? DEFAULT_MIN_DOWN;

/**
 * Hysteresis with guards, for one track: 'down' below `downBelow`, a rep when coming back above
 * `upAbove` (the gap keeps jitter from counting twice). The rep only counts if the 'down' lasted
 * `down` (MIN_DOWN_FRAMES frames and MIN_DOWN_MS unless the exercise has its own, see MIN_DOWN), and the whole rep at least `minRep` ms; otherwise the
 * phase still goes back to 'up', so the next real rep counts normally.
 */
export function trackStep(
  tr: RepTrack,
  value: number,
  downBelow: number,
  upAbove: number,
  t: number,
  minRep: number,
  down: MinDown = DEFAULT_MIN_DOWN,
): { track: RepTrack; rep: boolean } {
  // `downN` counts 30-fps frames: on a slower camera one frame stands for up to 2 of them (a frame
  // 66 ms or more after the last one), else a real fast rep that shows only one frame below the
  // threshold at 10–15 fps never counts. Single bad frames are still stopped by `minRep`.
  const n = tr.prevT === undefined ? 1 : Math.min(MIN_DOWN_FRAMES, Math.max(1, (t - tr.prevT) / FRAME_MS));
  if (value < downBelow) {
    if (tr.phase !== 'down') return { track: { phase: 'down', downT: t, downN: n, upT: tr.upT ?? t, prevT: t }, rep: false };
    return { track: { ...tr, downN: (tr.downN ?? 0) + n, prevT: t }, rep: false };
  }
  if (value > upAbove) {
    const rep =
      tr.phase === 'down' && (tr.downN ?? 0) >= down.frames - 1e-6 && t - (tr.downT ?? t) >= down.ms && t - (tr.upT ?? t) >= minRep;
    return { track: { phase: 'up', upT: t, prevT: t }, rep };
  }
  // In the gap before the first 'up' (start of the scan): the first rep starts at the last such frame.
  return { track: { ...tr, ...(tr.phase === 'unknown' ? { upT: t } : {}), prevT: t }, rep: false };
}

/**
 * Second check for the end of a rep (see hysteresis): a body height in image units (larger = higher,
 * e.g. hips and shoulders above the feet), independent of the main value. `top` is the body height
 * on the last frame at the top, `low` the lowest since the phase went 'down', `since`
 * when the main value first said 'up' while the body had not risen yet.
 */
export interface Rise {
  top?: number;
  low?: number;
  since?: number;
  // while waiting (since set): the highest body height seen since then
  peak?: number;
}
/** A rep only ends once the body has come back up this share of the way from its lowest point to its top. */
const RISE_SHARE = 0.5;
/**
 * The main value has said 'up' this long while the body never rose: the phase goes back to 'up'
 * without counting (the player stepped back, or a measure stayed wrong), so the next rep counts.
 * Long enough for a slow squat with a long glitch at the bottom (it ends once the body is up).
 */
const RISE_GIVE_UP_MS = 2500;

/**
 * The shared counter on the scan state (phase in `phase`, the rest in `track`); `lastT` is this frame's time.
 *
 * `body` (optional) is a second, independent height of the body (see Rise). With it, a rep only ends
 * when the body has really come back up: at least RISE_SHARE of the way from this rep's lowest
 * point back to the last top. The main value alone comes from one joint angle or one ratio per frame
 * and can jump for a few frames at the bottom (from the side MediaPipe swaps to the hidden leg or arm
 * and guesses it straight; head-on a narrower shoulder line or hips guessed too high raise the hip
 * ratio). Without this check such a jump ended the rep at the bottom, and standing up counted a
 * second one: one squat, two reps.
 */
function hysteresis(state: ScanState, value: number, downBelow: number, upAbove: number, body?: number): ScanState {
  const t = state.lastT ?? 0;
  const r = state.rise;
  if (body !== undefined && state.phase === 'down' && value > upAbove && r?.top !== undefined && r.low !== undefined) {
    const low = Math.min(r.low, body);
    if (body < low + RISE_SHARE * (r.top - low)) {
      const since = r.since ?? t;
      if (t - since < RISE_GIVE_UP_MS) {
        // Not back up yet: the frame stays in the gap, the rep is not over.
        return { ...state, track: { ...state.track, prevT: t }, rise: { ...r, low, since, peak: Math.max(r.peak ?? body, body) } };
      }
      // Given up: back to 'up' without counting.
      return { ...state, phase: 'up', track: { upT: t, prevT: t }, rise: { top: body } };
    }
  }
  const { track, rep } = trackStep({ ...state.track, phase: state.phase }, value, downBelow, upAbove, t, minRepMs(state.exerciseId), minDown(state.exerciseId));
  const { phase, ...rest } = track;
  let rise = r;
  if (body !== undefined) {
    // Waited for the rise, but the next rep already goes down (the player stood up while stepping
    // back, so the body looks smaller): that wait was the top. The rep is lost, the next ones count.
    // Between up and down the wait goes on.
    if (phase === 'down' && state.phase === 'down' && r?.since !== undefined) rise = value < downBelow ? { top: r.peak ?? r.top, low: body } : { ...r, low: Math.min(r.low ?? body, body) };
    else if (phase === 'down') rise = { top: r?.top, low: state.phase === 'down' ? Math.min(r?.low ?? body, body) : body };
    // The top is the body height on the last frame at the top, not the highest one: a player who
    // starts near the phone and steps back looks smaller, and an old, larger top would never be reached again.
    else if (value > upAbove) rise = { top: body };
  }
  return { ...state, phase, track: rest, reps: state.reps + (rep ? 1 : 0), rise };
}

/** Map a two-state pose to a pseudo-angle (active = 0, rest = 180) so the shared hysteresis applies. */
const pseudo = (active: boolean, rest: boolean) => (active ? 0 : rest ? 180 : 90);

/** Jumping jacks: open from this feet spread on (shoulder widths), closed below this at least (see step). */
const JACK_OPEN = 1.4;
const JACK_CLOSED = 1.1;
/** Jumping jacks: open needs the feet this many shoulder widths wider than on the last closed frame. */
const JACK_STEP = 0.4;
/** Jumping jacks: feet visibility needed (lower than usual, the feet blur during the jump). */
const JACK_FEET_VIS = 0.3;

/**
 * Leg raises head-on (phone on the floor at the feet or the head): the ankles' rise above the hips
 * in shoulder widths. Straight legs held up are about 1.5–3 (depending on how high the phone is),
 * lowered legs about 0 or below. The player's own top is learned (LIFT_TOP until then, clamped);
 * easy (knees bent, feet lifted with the shins about level) reaches less.
 */
const LIFT_TOP = {
  normal: { start: 2.0, min: 1.5, max: 3.0 },
  // phone at the feet (straight legs): the rise peaks near 75° and is about 2.1–3.6 at the top
  feet: { start: 2.2, min: 2.0, max: 4.0 },
  easy: { start: 1.3, min: 1.0, max: 2.5 },
};
/** Leg raises head-on: legs up from this share of the top on, down below this share. */
const LIFT_UP = 0.8;
/** From the feet (straight legs): 45° raises reach 0.65–0.9 of the top, full ones 0.96–1. */
const LIFT_UP_FEET = 0.93;
/** Phone at the head: shoulders at least this many shoulder widths below the hips in the picture. */
const LIFT_HEAD = 0.05;
/** Leg raises head-on: the last seen hip height is used this long while the hips are hidden. */
const HIP_HOLD_MS = 1500;
const LIFT_DOWN = 0.35;
/** Lying, head-on: the torso is foreshortened, shoulders at most this many shoulder widths above or below the hips (standing or sitting upright about 1.4). */
const LYING_TORSO = 1.2;

// ---------- stable view ----------

/**
 * The view the detectors use, kept between frames: `view` only changes after the other view was
 * seen VIEW_FRAMES frames in a row (`cand`, `n`, first seen at `since`) and for VIEW_MS. A frame
 * with the old view or an unclear one breaks the streak. While another view is pending (`cand`),
 * nothing is counted (see step).
 */
export interface ViewLock {
  view?: BodyView;
  cand?: BodyView;
  n: number;
  since: number;
}

const VIEW_FRAMES = 5;
const VIEW_MS = 300;

/** One frame of the view lock (pure). The first clear view is taken at once. */
export function settleView(lock: ViewLock | undefined, raw: BodyView | undefined, t: number): ViewLock {
  const cur: ViewLock = lock ?? { n: 0, since: t };
  if (!cur.view) return raw ? { view: raw, n: 0, since: t } : cur;
  if (!raw || raw === cur.view) return cur.cand ? { view: cur.view, n: 0, since: t } : cur;
  const n = cur.cand === raw ? cur.n + 1 : 1;
  const since = cur.cand === raw ? cur.since : t;
  if (n >= VIEW_FRAMES && t - since >= VIEW_MS - 1) return { view: raw, n: 0, since: t };
  return { view: cur.view, cand: raw, n, since };
}

/** What a view switch clears: the phase and everything measured in the old view's units. */
const VIEW_RESET: Partial<ScanState> = {
  phase: 'unknown',
  smooth: null,
  track: undefined,
  rise: undefined,
  arms: undefined,
  legs: undefined,
  standRef: undefined,
  swRef: undefined,
  thighRef: undefined,
  stand: undefined,
  pushRef: undefined,
  plankRef: undefined,
  support: undefined,
  dip: undefined,
  jackOpen: undefined,
  jackClosed: undefined,
  liftTop: undefined,
  legHip: undefined,
};

/**
 * The camera picture was turned (the phone was rotated, see orientation.ts): the landmarks jump to
 * other places, so the smoothing, the view and everything measured in the old picture start over.
 * What was counted (reps, hold time, stretch progress) is kept.
 */
export function resetForTurn(state: ScanState): ScanState {
  return { ...state, ...VIEW_RESET, lmSmooth: undefined, viewLock: undefined, view: undefined, missing: undefined, wrongView: undefined };
}

/** Exercises that run another exercise's detector: chin-ups like pull-ups, the easy kneeraises and jump squats. */
function alias(id: string, easy: boolean): string {
  if (id === 'chinups') return 'pullups';
  if (id === 'kneeraises' && easy) return 'legraises';
  if (id === 'jumpsquats' && easy) return 'squats';
  return id;
}

/** The view this frame shows, as the exercise's detector judges it; undefined when unclear. */
function rawView(id: string, lm: Point[], aspect: number, easy: boolean): BodyView | undefined {
  if (!lm.length) return undefined;
  switch (id) {
    case PRESENCE:
      return undefined;
    case 'pushups':
    case 'diamond':
    case 'plank':
      // bodyView says 'side' as soon as one shoulder is hidden; with none seen the view is unclear.
      return vis(lm[L.shoulder]) > 0.5 || vis(lm[R.shoulder]) > 0.5 ? bodyView(lm, aspect) : undefined;
    case 'situps':
    case 'mountain':
    case 'pike':
    case 'bridge':
    case 'hollow':
    case 'superman':
    case 'legraises':
      return facing(lm, aspect, true);
    case 'pullups':
      return facing(lm, aspect, easy);
    case 'sideplank': {
      if (!visible(lm, [L.shoulder, R.shoulder, L.hip, R.hip])) return undefined;
      // Seen with chest or back toward the camera, the shoulders are stacked one above the other
      // and far apart in the image (> 0.25 torso lengths); standing sideways they overlap.
      const T = dist(mid(lm[L.shoulder], lm[R.shoulder]), mid(lm[L.hip], lm[R.hip]), aspect) || 0.0001;
      return dist(lm[L.shoulder], lm[R.shoulder], aspect) > 0.25 * T ? 'front' : 'side';
    }
    default:
      return facing(lm, aspect);
  }
}

/** Some of these landmarks jumped this frame and are held back by the smoothing (see smoothLandmarks). */
const jumping = (f: LandmarkFilter | undefined, idx: number[]) => !!f && idx.some((i) => (f.jumps[i] ?? 0) > 0);

/**
 * Feed one frame. `t` is a timestamp in ms. Returns the next state; nothing is
 * counted while the needed body parts are not clearly visible, or while the player
 * is clearly seen from a view the exercise cannot use (then `wrongView` says which
 * view is needed). `easy` switches to the easier variant's thresholds (see VARIANTS in game.ts).
 *
 * Every exercise works on smoothed landmarks (see smoothLandmarks: calmer points, single-frame
 * outliers held back) and on a stable view (see settleView). When the view really switches, the
 * phase and everything measured in the old view are cleared, so a view change never completes a rep.
 */
export function step(state: ScanState, lm: Point[] | undefined, t: number, aspect = 1, easy = false): ScanState {
  const valid = !!lm && lm.length >= 29;
  const lmSmooth = valid ? smoothLandmarks(state.lmSmooth, lm, aspect, state.lastT === null ? 0 : t - state.lastT, JUMP_SCALE_BY_EXERCISE[state.exerciseId] ?? 1) : state.lmSmooth;
  // No person found: run the detector on an empty frame, so it reports all its parts as missing.
  const pts = valid && lmSmooth ? lmSmooth.pts : [];
  const id = alias(state.exerciseId, easy);
  const viewLock = settleView(state.viewLock, rawView(id, pts, aspect, easy), t);
  // Until a view is clear, the detectors work as seen from the side.
  const switched = (viewLock.view ?? 'side') !== (state.viewLock?.view ?? 'side');
  const cur: ScanState = { ...state, exerciseId: id, lmSmooth, viewLock, ...(switched ? VIEW_RESET : {}) };
  // Nobody in the picture: no view either, so the detectors report the missing parts instead of
  // asking to turn (the lock itself is kept for when the player comes back).
  const out = detect(cur, pts, t, aspect, easy, pts.length ? viewLock.view : undefined);
  // Another view is showing up (not yet taken over): this frame is judged in the old view's terms,
  // so it may neither count nor move the counters; the UI hints still come through.
  const frozen: Partial<ScanState> = viewLock.cand
    ? { reps: cur.reps, phase: cur.phase, track: cur.track, rise: cur.rise, dip: cur.dip, shallowT: cur.shallowT, arms: cur.arms, legs: cur.legs, holdMs: cur.holdMs, poseMs: cur.poseMs, poseIndex: cur.poseIndex, poseName: cur.poseName, inPosition: false }
    : {};
  return { ...out, ...frozen, exerciseId: state.exerciseId };
}

/** The detectors, on smoothed landmarks `pts` and the stable view `seen` (see step). */
function detect(state: ScanState, pts: Point[], t: number, aspect: number, easy: boolean, seen: BodyView | undefined): ScanState {
  const id = state.exerciseId;
  const dt = state.lastT === null ? 0 : Math.min(t - state.lastT, 500);
  // view, missing and wrongView describe this frame only
  const { view: _view, missing: _missing, wrongView: _wrong, ...rest } = state;
  const base: ScanState = { ...rest, lastT: t };
  const s = side(pts);
  const P = (i: number) => pts[i];
  // Per-frame weights below are tuned for 30 fps; `n` scales them to this frame's time (see rate).
  const n = frameUnits(dt);
  /** Half old, half new per 30-fps frame (about 50 ms behind), on any frame rate. */
  const mix = (old: number | null, v: number) => (old === null ? v : old + rate(0.5, n) * (v - old));
  const ema = (v: number) => mix(state.smooth, v);
  const hold = (ok: boolean): ScanState => ({ ...base, bodyVisible: true, inPosition: ok, holdMs: state.holdMs + (ok ? dt : 0) });
  const lost = (missing: string[], extra: Partial<ScanState> = {}): ScanState => ({ ...base, bodyVisible: false, inPosition: false, missing, ...extra });
  /** The needed parts that are not clearly visible; empty when all are seen. */
  const need = (idx: number[]) => missingParts(pts, idx);
  /**
   * The player is clearly seen from the wrong view for an exercise that needs `needed`: count
   * nothing (the phase is kept), and tell the UI which view is needed.
   */
  const wrongView = (view: BodyView | undefined, needed: BodyView): ScanState | null =>
    view && view !== needed ? { ...base, bodyVisible: true, inPosition: false, view, wrongView: needed } : null;

  switch (id) {
    case STRETCH:
      return stretchStep(state, pts, dt, aspect, base, easy, seen);
    case PRESENCE: {
      // Timer for stretching and the like: runs only while the player is clearly in view.
      const miss = need([s.shoulder, s.hip]);
      return miss.length ? { ...hold(false), bodyVisible: false, missing: miss } : hold(true);
    }
    case 'pushups':
    case 'diamond': {
      // No shoulder seen yet: the view is unknown, only ask for the shoulders.
      if (!seen) return lost(need([L.shoulder, R.shoulder]));
      const view = seen;
      if (view === 'front') return frontPushupStep(state, base, pts, aspect, id === 'diamond');
      // From the side. Knee push-ups count too: the check uses the shoulder–hip line only; the
      // hand width cannot be seen, so diamond counts like a push-up.
      const miss = need([s.shoulder, s.elbow, s.wrist, s.hip]);
      if (miss.length) return lost(miss, { view });
      // Only count with the body roughly horizontal, so arm bends while standing do not count.
      // Down below 110° at the elbow, up above 150° (SIDE_DOWN, SIDE_UP); shallower dips only set the hint.
      const flat = tilt(P(s.shoulder), P(s.hip), aspect) < 45;
      const a = ema(angle(P(s.shoulder), P(s.elbow), P(s.wrist), aspect));
      const next = { ...base, bodyVisible: true, smooth: a, view };
      // Rise check (see hysteresis): the shoulders themselves come back up (image height, both sides).
      const body = -avg(P(L.shoulder).y, P(R.shoulder).y);
      return flat ? markShallow(state, hysteresis(next, a, SIDE_DOWN, SIDE_UP, body), a, SIDE_PARTIAL, SIDE_UP) : next;
    }
    case 'squats':
    case 'lunges': {
      // A rep needs a real body drop, not just a low number: the knees must bend and the shoulders
      // must come down with the hips (see bodyDrop). Waving or crossing the arms makes MediaPipe
      // move hip and knee points, but not the shoulders.
      const lunge = id === 'lunges';
      // Frames where a needed point jumped (held back by the smoothing) change nothing.
      const steady = !jumping(state.lmSmooth, FRONT_LEG_PARTS);
      if (seen === 'front') {
        // Head-on the knee bends toward the camera and its angle cannot be measured: count the hip
        // drop instead, as a share of the player's own standing hip height (see hipOverAnkles).
        // That is learned from frames with both thighs upright (see thighDrops): it jumps up at
        // once and follows lower values slowly, so frames on the way down barely move it.
        // Squats and lunges both lower the hips to about half (side view: knee angle below 110°).
        const view: BodyView = 'front';
        const miss = need(FRONT_LEG_PARTS);
        if (miss.length) return lost(miss, { view });
        const drops = thighDrops(pts, aspect);
        const thighRef = learnThigh(state.thighRef, Math.min(...drops), steady);
        const standing = steady && thighStanding(drops, thighRef);
        // Measured in shoulder widths, but never in a narrower one than while standing (swRef): at the
        // bottom the arms reach forward and the shoulder points move inward (or the player turns a
        // little), which raised the hip ratio. Leaning toward the phone makes them look wider; that is kept.
        const sw = shoulderWidth(pts, aspect);
        const swRef = learnSw(state.swRef, sw, standing, n);
        const raw = hipOverAnkles(pts, aspect, Math.max(sw, swRef ?? sw));
        const standRef = learnStand(state.standRef, raw, standing, n);
        const h = ema(raw / (standRef ?? STAND_HIP_SW));
        // Lunges: standing up in the split stance (instead of with the feet together) is lower.
        const [down, up] = lunge ? [0.7, 0.82] : easy ? [0.8, 0.9] : [0.7, 0.88];
        // Knees bent: the more bent thigh at most 0.7 shin lengths above its knee (easy 0.8;
        // standing about 1.05, at a hip ratio of 0.7 about 0.4, at 0.8 about 0.6).
        const bent = thighBent(drops, thighRef, easy && !lunge ? 0.76 : 0.67);
        // Standing heights for bodyDrop: from upright thighs, or from frames back at the top (the
        // split stance of a lunge never has both thighs upright).
        const top = steady && h > up;
        const d = bodyDrop(state.stand, avg(P(L.hip).y, P(R.hip).y), avg(P(L.shoulder).y, P(R.shoulder).y), avg(P(L.ankle).y, P(R.ankle).y), standing || top, 0.12, n);
        const next = { ...base, bodyVisible: true, smooth: h, view, standRef, swRef, thighRef, stand: d.stand };
        if (!steady) return next;
        return hysteresis(next, bent && d.real ? h : Math.max(h, down), down, up, bodyHeight(pts, avg(P(L.ankle).y, P(R.ankle).y)));
      }
      const view: BodyView = 'side';
      const legs = lunge ? [L, R] : [s];
      const miss = need([s.shoulder, ...legs.flatMap((g) => [g.hip, g.knee, g.ankle])]);
      if (miss.length) return lost(miss, { view });
      // Squats: the visible knee; lunges: the more bent knee (from the side the legs may swap).
      const k = Math.min(...legs.map((g) => angle(P(g.hip), P(g.knee), P(g.ankle), aspect)));
      const [down, up] = lunge ? [115, 155] : [easy ? 130 : 110, 160];
      // The knee angle must come with the hips dropping (110° is about 19 % of the standing hip
      // height, 130° about 10 %): at least 12 %, easy 6 %. Lunges: the feet are the lower ankle.
      const ankleY = Math.max(...legs.map((g) => P(g.ankle).y));
      const hipY = avg(...legs.map((g) => P(g.hip).y));
      const d = bodyDrop(state.stand, hipY, P(s.shoulder).y, ankleY, steady && k > 160, easy ? 0.06 : 0.12, n);
      const a = ema(k);
      const next = { ...base, bodyVisible: true, smooth: a, view, stand: d.stand };
      if (!steady) return next;
      return hysteresis(next, d.real ? a : Math.max(a, down), down, up, bodyHeight(pts, Math.max(P(L.ankle).y, P(R.ankle).y)));
    }
    case 'jacks': {
      // Legs and arms open sideways: invisible from the side.
      const view = seen;
      const wrong = wrongView(view, 'front');
      if (wrong) return wrong;
      // During the jump hands and feet blur and their visibility dips; a lower threshold for them
      // keeps the count going (a frame that still misses them keeps the phase, see `lost`).
      const miss = [...need([L.shoulder, R.shoulder]), ...missingParts(pts, [L.wrist, R.wrist], ARM_VIS), ...missingParts(pts, [L.ankle, R.ankle], JACK_FEET_VIS)];
      if (miss.length) return lost(miss, { view });
      const shoulderW = Math.abs(P(L.shoulder).x - P(R.shoulder).x) * aspect || 0.0001;
      const feet = (Math.abs(P(L.ankle).x - P(R.ankle).x) * aspect) / shoulderW;
      const shoulderY = avg(P(L.shoulder).y, P(R.shoulder).y);
      // Open: both hands above the shoulders and the feet clearly apart (at least JACK_OPEN shoulder
      // widths, so waving the arms with the feet together never counts).
      // The feet must also open by JACK_STEP from where they last stood closed: after wide jacks
      // "closed" reaches up to a medium stance, and waving the arms there must not count.
      const armsUp = P(L.wrist).y < P(L.shoulder).y && P(R.wrist).y < P(R.shoulder).y;
      const open = armsUp && feet > JACK_OPEN && (state.jackClosed === undefined || feet >= state.jackClosed + JACK_STEP);
      // Learn the player's own open spread: it jumps up at once and sinks slowly.
      const ref = state.jackOpen;
      const jackOpen = !open ? ref : ref === undefined || feet > ref ? feet : ref + rate(0.05, n) * (feet - ref);
      // Closed: the hands on average at least half a shoulder width below the shoulders (not yet on
      // the way down at shoulder height) and the feet back together. Many players land in a hip-width stance (0.8–1.1
      // shoulder widths), so "together" is relative to the own open spread: below 70 % of it, at
      // least JACK_CLOSED, and always 0.4 shoulder widths below it. Lifting only the legs never
      // reaches "open", so it does not count either.
      const closeBelow = Math.max(JACK_CLOSED, Math.min(0.7 * (jackOpen ?? JACK_OPEN), (jackOpen ?? JACK_OPEN) - 0.4));
      const armsDown = avg(P(L.wrist).y, P(R.wrist).y) > shoulderY + 0.5 * shoulderW;
      const closed = armsDown && feet < closeBelow;
      const jackClosed = closed ? feet : state.jackClosed;
      // map to a pseudo-angle: open = 0, closed = 180, so the shared hysteresis applies
      const v = pseudo(open, closed);
      return hysteresis({ ...base, bodyVisible: true, smooth: v, view, jackOpen, jackClosed }, v, 45, 135);
    }
    case 'pullups': {
      if (easy) {
        // Australian pull-ups: body under a low bar, counted on the elbow angle like rows. The arms
        // pull toward the camera when it is at the head or the feet, so this needs the side view.
        const view = seen;
        const wrong = wrongView(view, 'side');
        if (wrong) return wrong;
        const miss = need([s.shoulder, s.elbow, s.wrist, s.hip]);
        if (miss.length) return lost(miss, { view });
        const k = angle(P(s.shoulder), P(s.elbow), P(s.wrist), aspect);
        const a = ema(k);
        // Lying back under the bar: the torso is inclined (flatter than 65°), so rows or curls
        // standing upright do not count. The hands hold the bar: a pull only counts with the wrist
        // still where it was with straight arms (see Support) and the chest come up to it (shoulder
        // at least 0.25 arm lengths closer to the hand). Moving only the arms moves the hands.
        const inclined = tilt(P(s.shoulder), P(s.hip), aspect) < 65;
        const support = learnSupport(state.support, inclined && k > 140, P(s.wrist), P(s.shoulder), armLength(pts, s, aspect));
        const pulled =
          inclined && !!support && handStill(support, P(s.wrist), aspect) && dist(P(s.shoulder), support.wrist, aspect) < dist(support.shoulder, support.wrist, aspect) - 0.25 * support.scale;
        return hysteresis({ ...base, bodyVisible: true, smooth: a, view, support }, pulled ? a : Math.max(a, 80), 80, 140);
      }
      // Works from the front and the side: "up" = chin over the bar, i.e. the nose above the hands,
      // "down" = hanging with straight arms. Wide grips bend the elbows sideways (best seen from the
      // front), chin-ups forward (best seen from the side); the nose check works either way.
      const view = seen;
      const miss = need([NOSE, s.shoulder, s.elbow, s.wrist]);
      if (miss.length) return lost(miss, { view });
      const wrists = [L.wrist, R.wrist].filter((i) => vis(P(i)) > 0.5);
      const wristY = wrists.reduce((sum, i) => sum + P(i).y, 0) / wrists.length;
      const next = { ...base, bodyVisible: true, view };
      // Hanging from the bar, the hands are above the shoulders all the time.
      if (wristY >= P(s.shoulder).y) return next;
      const straight = angle(P(s.shoulder), P(s.elbow), P(s.wrist), aspect) > 145;
      const hanging = straight && P(NOSE).y > wristY;
      // The hands hold the bar and stay put while the body rises; raising or waving the arms moves
      // the hands instead, so the nose only "passes the hands" with them where they were when hanging.
      const ref = hanging ? { nose: P(NOSE).y, wrist: wristY } : state.hang;
      const still = !!ref && Math.abs(wristY - ref.wrist) < 0.4 * Math.max(ref.nose - ref.wrist, 0.0001);
      const top = P(NOSE).y < wristY && still;
      // "down" here means pulled up; a rep completes when hanging with straight arms again
      const v = pseudo(top, hanging);
      return hysteresis({ ...next, smooth: v, hang: ref }, v, 45, 135);
    }
    case 'plank': {
      // No shoulder seen yet: the view is unknown, only ask for the shoulders.
      if (!seen) return lost(need([L.shoulder, R.shoulder]));
      const view = seen;
      if (view === 'front') {
        // Head-on only shoulders and arms are needed; hips and feet hide behind the body (see frontPlank).
        const miss = [...need([L.shoulder, R.shoulder]), ...missingParts(pts, [L.elbow, R.elbow], ARM_VIS)];
        if (miss.length) return lost(miss, { view, plankRef: undefined });
        // The shoulders stay still in a plank: the time only runs while they are within 0.25
        // shoulder widths of where they were (followed at 3 % per frame, about 1 s at 30 fps, so
        // slow drift and settling in are fine, rocking or walking about is not).
        const shoulders = mid(P(L.shoulder), P(R.shoulder));
        const ref = state.plankRef;
        const still = !ref || dist(shoulders, ref, aspect) < 0.25 * shoulderWidth(pts, aspect);
        const k = rate(0.03, n);
        const plankRef = !ref ? shoulders : { x: ref.x + k * (shoulders.x - ref.x), y: ref.y + k * (shoulders.y - ref.y) };
        return { ...hold(frontPlank(pts, aspect) && still), view, plankRef };
      }
      // Easy: knee plank, so the line runs shoulder–hip–knee instead of to the ankle.
      const end = easy ? s.knee : s.ankle;
      const miss = need([s.shoulder, s.hip, end]);
      if (miss.length) return lost(miss, { view });
      const straight = angle(P(s.shoulder), P(s.hip), P(end), aspect) > 155;
      const flat = tilt(P(s.shoulder), P(end), aspect) < 35;
      return { ...hold(straight && flat), view };
    }
    case 'wallsit': {
      /**
       * Once the player was seen standing (thighs upright, no jumping leg points), the sit must be a
       * real body drop as in a squat (see bodyDrop): the hips lower by at least 12 % (easy 8 %) and the
       * shoulders down with them, so arms passing the hips (MediaPipe drags the hip points) do not
       * run the timer. Before any standing frame there is nothing to compare with: the pose alone counts.
       */
      const wallsitDrop = (standing: boolean, feetY: number, shoulderY: number) => {
        const steady = !jumping(state.lmSmooth, FRONT_LEG_PARTS);
        const hipY = seen === 'front' ? avg(P(L.hip).y, P(R.hip).y) : P(s.hip).y;
        const d = bodyDrop(state.stand, hipY, shoulderY, feetY, steady && standing, easy ? 0.08 : 0.12, n);
        return { stand: d.stand, real: steady && (!d.stand || d.real) };
      };
      if (seen === 'front') {
        // Head-on: thighs level means the hips are about as low as the knees (see thighDrops).
        // 0.42 is about a 100° knee angle (110° with the phone low), 0.75 about 130°. Below -0.5 the
        // hips sink well under the knees (sitting on the floor, deep squat).
        const view: BodyView = 'front';
        const miss = need(FRONT_LEG_PARTS);
        if (miss.length) return lost(miss, { view });
        // Both thighs about level (the less bent one counts), not sunk far below the knees.
        const drops = thighDrops(pts, aspect);
        const d = Math.max(...drops);
        const w = wallsitDrop(Math.min(...drops) > 0.85, avg(P(L.ankle).y, P(R.ankle).y), avg(P(L.shoulder).y, P(R.shoulder).y));
        return { ...hold(d > -0.5 && d < (easy ? 0.75 : 0.42) && w.real), view, stand: w.stand };
      }
      const view: BodyView = 'side';
      const miss = need([s.shoulder, s.hip, s.knee, s.ankle]);
      if (miss.length) return lost(miss, { view });
      const k = angle(P(s.hip), P(s.knee), P(s.ankle), aspect);
      const w = wallsitDrop(k > 160, P(s.ankle).y, P(s.shoulder).y);
      return { ...hold(k > 70 && k < (easy ? 140 : 120) && w.real), view, stand: w.stand };
    }
    case 'situps': {
      // The torso rises toward a camera at the head or the feet: needs the side view.
      const view = seen;
      const wrong = wrongView(view, 'side');
      if (wrong) return wrong;
      const miss = need([s.shoulder, s.hip, s.knee]);
      if (miss.length) return lost(miss, { view });
      // Lying down: the thigh is never upright. Bowing forward while standing does not count.
      const lying = tilt(P(s.hip), P(s.knee), aspect) < 70;
      const a = ema(angle(P(s.shoulder), P(s.hip), P(s.knee), aspect));
      const next = { ...base, bodyVisible: true, smooth: a, view };
      // The torso itself must rise: shoulders above the hips, torso steeper than 30° (easy 20°; a
      // full sit-up about 50–80°, a half one about 35–45°). Pulling the knees to the chest while
      // lying flat also closes the hip angle, but leaves the torso on the floor.
      const down = easy ? 110 : 95;
      const torsoUp = P(s.shoulder).y < P(s.hip).y && tilt(P(s.shoulder), P(s.hip), aspect) > (easy ? 20 : 30);
      // "down" = sat up; a rep completes when lying back again
      return lying ? hysteresis(next, torsoUp ? a : Math.max(a, down), down, 125) : next;
    }
    case 'curls': {
      if (seen === 'front') {
        // Head-on the forearm swings toward the camera, so count how high each wrist rises toward
        // its shoulder (see frontCurl), both arms on their own; reps follow the busier arm, as the
        // side view counts one arm.
        const view: BodyView = 'front';
        const miss = [...need(FRONT_ARM_PARTS), ...missingParts(pts, [L.hip, R.hip], HIP_VIS)];
        if (miss.length) return lost(miss, { view });
        const sw = shoulderWidth(pts, aspect);
        const upright = avg(P(L.hip).y, P(R.hip).y) - avg(P(L.shoulder).y, P(R.shoulder).y) > 0.8 * sw;
        // (cleared on a view switch, so the smoothing restarts after the side view)
        const prev = state.arms ?? [
          { phase: 'unknown' as Phase, smooth: null, reps: 0 },
          { phase: 'unknown' as Phase, smooth: null, reps: 0 },
        ];
        const arms = [L, R].map((arm, i) => {
          const c = frontCurl(pts, arm, aspect);
          const last = prev[i].smooth;
          if (c === null || !upright) return prev[i];
          const v = mix(last, c);
          // "down" = curled; a rep completes when the arm hangs straight again (with the rep guards)
          const { track, rep } = trackStep(prev[i], v, 0.4, 1.2, t, minRepMs(id));
          return { ...track, smooth: v, reps: prev[i].reps + (rep ? 1 : 0) };
        });
        const more = Math.max(arms[0].reps, arms[1].reps) - Math.max(prev[0].reps, prev[1].reps);
        const phase: Phase = arms.some((a) => a.phase === 'down') ? 'down' : arms.every((a) => a.phase === 'up') ? 'up' : state.phase;
        return { ...base, bodyVisible: true, view, arms, phase, reps: state.reps + more, smooth: null };
      }
      const view: BodyView = 'side';
      const miss = need([s.shoulder, s.elbow, s.wrist, s.hip]);
      if (miss.length) return lost(miss, { view });
      const upright = tilt(P(s.shoulder), P(s.hip), aspect) > 60;
      // The elbow stays low beside the body (pressing or raising the arm forward is no curl).
      const elbowLow = P(s.elbow).y - P(s.shoulder).y > 0.5 * dist(P(s.shoulder), P(s.elbow), aspect);
      const a = ema(angle(P(s.shoulder), P(s.elbow), P(s.wrist), aspect));
      const next = { ...base, bodyVisible: true, smooth: a, view };
      // "down" = curled; a rep completes when the arm is straight again
      return upright && elbowLow ? hysteresis(next, a, 60, 140) : next;
    }
    case 'press': {
      // Heights only, so it works from the front and the side. From the side the far arm may hide
      // behind the head: then the near arm is enough.
      const view = seen;
      const arms = view === 'side' ? [s] : [L, R];
      const miss = need([NOSE, ...arms.flatMap((a) => [a.shoulder, a.wrist])]);
      if (miss.length) return lost(miss, { view });
      // Pressed: the hands clearly above the head (not just at the forehead), i.e. more than 0.7× the
      // torso length above their shoulder, or 1.8× the nose–shoulder height while the hips are out
      // of the picture. Compared with the shoulder, not the nose: from the side the near hand is
      // closer to the camera than the nose, and a low phone makes nearer points look higher.
      const hipsSeen = vis(P(s.hip)) > HIP_VIS;
      const reach = hipsSeen ? 0.7 * Math.abs(P(s.hip).y - P(s.shoulder).y) : 1.8 * (P(s.shoulder).y - P(NOSE).y);
      const pressed = arms.every((a) => P(a.wrist).y < P(a.shoulder).y - reach);
      const start = arms.every((a) => P(a.wrist).y > P(a.shoulder).y);
      const v = pseudo(pressed, start);
      return hysteresis({ ...base, bodyVisible: true, smooth: v, view }, v, 45, 135);
    }
    case 'rows': {
      // The band is pulled toward the body, i.e. toward a camera in front: needs the side view.
      const view = seen;
      const wrong = wrongView(view, 'side');
      if (wrong) return wrong;
      const miss = need([s.shoulder, s.elbow, s.wrist]);
      if (miss.length) return lost(miss, { view });
      const k = angle(P(s.shoulder), P(s.elbow), P(s.wrist), aspect);
      const a = ema(k);
      const below = P(s.wrist).y > P(s.shoulder).y;
      // Pulling the band takes the elbow back past the body; a curl bends the arm as much but keeps
      // the elbow under the shoulder. Forward is where the hand was with the arm extended (see
      // Support, here measured in upper-arm lengths): a pull only counts with the elbow more than
      // 0.25 upper arms behind the shoulder. Forward is only learned with the hand clearly in front
      // (more than 0.5 upper arms; hanging straight down it is not), so until the arm was extended
      // to the front nothing counts.
      const upper = dist(P(s.shoulder), P(s.elbow), aspect) || 0.0001;
      const ahead = Math.abs(P(s.wrist).x - P(s.shoulder).x) * aspect > 0.5 * upper;
      const support = learnSupport(state.support, below && ahead && k > 140, P(s.wrist), P(s.shoulder), upper);
      const fwd = support ? Math.sign(support.wrist.x - support.shoulder.x) : 0;
      const back = (P(s.shoulder).x - P(s.elbow).x) * fwd * aspect > 0.25 * upper;
      const next = { ...base, bodyVisible: true, smooth: a, view, support };
      // hands stay below the shoulders; "down" = pulled, a rep completes on extension
      return below ? hysteresis(next, back ? a : Math.max(a, 80), 80, 140) : next;
    }
    case 'swings': {
      // Heights only, so it works from the front and the side.
      const view = seen;
      const front = view === 'front';
      const miss = need(front ? [L.shoulder, R.shoulder, s.hip, s.wrist] : [s.shoulder, s.hip, s.wrist]);
      if (miss.length) return lost(miss, { view });
      const torso = Math.abs(P(s.hip).y - P(s.shoulder).y);
      // At or above shoulder height; the margin also covers the bell swinging toward or away from the
      // camera, which makes it look a little lower or higher.
      const top = P(s.wrist).y <= P(s.shoulder).y + 0.2 * torso;
      const bottom = P(s.wrist).y > P(s.hip).y;
      // A swing comes from the hips: at the bottom the torso is hinged forward. Raising straight arms
      // while standing upright (a front raise) does not count. From the side: torso flatter than 65°
      // (upright 90°). Head-on the torso does not tilt in the image but gets shorter: the
      // shoulder–hip height in shoulder widths below 0.85× the player's own upright value, learned
      // from frames with the hands above the hips (about cos of the hinge: 0.57 at 55°).
      const gap = torso / shoulderWidth(pts, aspect);
      const standRef = front ? learnStand(state.standRef, gap, !bottom, n) : state.standRef;
      const hinged = front ? standRef !== undefined && gap < 0.85 * standRef : tilt(P(s.shoulder), P(s.hip), aspect) < 65;
      const v = pseudo(top, bottom && hinged);
      return hysteresis({ ...base, bodyVisible: true, smooth: v, view, standRef }, v, 45, 135);
    }
    case 'burpees': {
      if (seen === 'front') {
        // Head-on the torso does not tilt in the image: compare hip and shoulder heights instead
        // (see frontBurpee). Mapped to the side view's tilt angles, without smoothing.
        const view: BodyView = 'front';
        const miss = missingFront(pts, [L.shoulder, R.shoulder]);
        if (miss.length) return lost(miss, { view });
        const b = frontBurpee(pts, aspect);
        // Standing up again means on the feet: hips well above the ankles (more than 1.5 shoulder
        // widths; standing about 2.3, sitting on the floor about 0), so lying down and sitting up
        // is no burpee. Without the ankles clearly seen, the frame does not count as up.
        const onFeet = visible(pts, [L.ankle, R.ankle]) && hipOverAnkles(pts, aspect) > 1.5;
        const v = b === 'down' ? 0 : b === 'up' && onFeet ? 90 : 45;
        return hysteresis({ ...base, bodyVisible: true, smooth: v, view }, v, 30, 60);
      }
      const view: BodyView = 'side';
      const miss = need([s.shoulder, s.hip]);
      if (miss.length) return lost(miss, { view });
      // torso tilt: plank (< 30) is "down", standing again (> 60) completes the rep
      const a = ema(tilt(P(s.shoulder), P(s.hip), aspect));
      const next = { ...base, bodyVisible: true, smooth: a, view };
      // Bending over with straight legs also tilts the torso flat: no "down" while the knee is
      // clearly below the hip (legs upright under the body instead of stretched back).
      const T = dist(P(s.shoulder), P(s.hip), aspect);
      const legsUnder = vis(P(s.knee)) > 0.5 && P(s.knee).y - P(s.hip).y > 0.6 * T;
      if (legsUnder && a < 30) return next;
      // Up again means standing on the feet: the ankle clearly seen and more than one torso length
      // below the hip (standing about 1.7, sitting on the floor about 0), so lying down and
      // sitting up is no burpee.
      const onFeet = vis(P(s.ankle)) > 0.5 && P(s.ankle).y - P(s.hip).y > T;
      return hysteresis(next, a > 60 && !onFeet ? 45 : a, 30, 60);
    }
    case 'mountain': {
      // Knees driven toward the chest hide under the body head-on: needs the side view.
      const view = seen;
      const wrong = wrongView(view, 'side');
      if (wrong) return wrong;
      const miss = need([L.shoulder, L.hip, L.knee, R.shoulder, R.hip, R.knee, s.elbow, s.wrist]);
      if (miss.length) return lost(miss, { view });
      // In the push-up position: torso about horizontal and held up on the hands, i.e. the wrist
      // more than half an arm length below the shoulder. Lying on the back or the side and pulling
      // the knees in does not count (the shoulders lie on the floor, level with the hands).
      const horizontal = tilt(P(s.shoulder), P(s.hip), aspect) < 45 && P(s.wrist).y - P(s.shoulder).y > 0.5 * armLength(pts, s, aspect);
      const prev = state.legs ?? [
        { phase: 'unknown' as Phase, smooth: null },
        { phase: 'unknown' as Phase, smooth: null },
      ];
      if (!horizontal) return { ...base, bodyVisible: true, legs: prev, view };
      // Each leg on its own, so fast alternating still counts every knee drive.
      let reps = state.reps;
      const legs = [L, R].map((leg, i) => {
        const raw = angle(P(leg.shoulder), P(leg.hip), P(leg.knee), aspect);
        const a = mix(prev[i].smooth, raw);
        const { track, rep } = trackStep(prev[i], a, 100, 140, t, minRepMs(id));
        if (rep) reps += 1;
        return { ...track, smooth: a };
      });
      const phase: Phase = legs.some((l) => l.phase === 'down') ? 'down' : legs.every((l) => l.phase === 'up') ? 'up' : state.phase;
      return { ...base, bodyVisible: true, reps, legs, phase, smooth: Math.min(legs[0].smooth, legs[1].smooth), view };
    }
    // ---------- calisthenics ----------
    case 'chinups':
      // Same movement as pull-ups (and Australian pull-ups for the easy variant), only the grip differs.
    case 'dips': {
      // Elbows bend backward, toward a camera behind or in front: needs the side view.
      const view = seen;
      const wrong = wrongView(view, 'side');
      if (wrong) return wrong;
      const miss = need([s.shoulder, s.elbow, s.wrist, s.hip]);
      if (miss.length) return lost(miss, { view });
      // Torso upright and the hands pushing down (clearly below the elbows: the forearm points
      // down, steeper than 30°): bending the arms while lying (push-ups) or curling (the forearm
      // comes up to level and above) does not count.
      const upright = tilt(P(s.shoulder), P(s.hip), aspect) > 50;
      const handsDown = P(s.wrist).y - P(s.elbow).y > 0.5 * dist(P(s.elbow), P(s.wrist), aspect);
      const k = angle(P(s.shoulder), P(s.elbow), P(s.wrist), aspect);
      const a = ema(k);
      // The hands stay on the bars (or the bench) and the body sinks: a dip only counts with the
      // wrist still where it was with straight arms (see Support) and the shoulder at least 0.2 arm
      // lengths lower than there (a 90° dip: about 0.4–0.5). Bending the arms while standing
      // (triceps kickbacks) leaves the shoulder where it is.
      const posture = upright && handsDown;
      const support = learnSupport(state.support, posture && k > 145, P(s.wrist), P(s.shoulder), armLength(pts, s, aspect));
      const sank = !!support && handStill(support, P(s.wrist), aspect) && P(s.shoulder).y - support.shoulder.y > 0.2 * support.scale;
      const next = { ...base, bodyVisible: true, smooth: a, view, support };
      // Easy (bench dips, feet close): a little less deep.
      const down = easy ? 105 : 95;
      return posture ? hysteresis(next, sank ? a : Math.max(a, down), down, 145) : next;
    }
    case 'pike': {
      const view = seen;
      const wrong = wrongView(view, 'side');
      if (wrong) return wrong;
      const miss = need([s.shoulder, s.elbow, s.wrist, s.hip, s.ankle]);
      if (miss.length) return lost(miss, { view });
      // Inverted V: the hips are the highest point and the body bends at the hips (below 120°, easy
      // "flach": below 150°); the hands are on the floor below the shoulders.
      const hipHigh = P(s.hip).y < P(s.shoulder).y && P(s.hip).y < P(s.ankle).y;
      const piked = angle(P(s.shoulder), P(s.hip), P(s.ankle), aspect) < (easy ? 150 : 120);
      const handsDown = P(s.wrist).y > P(s.shoulder).y;
      const k = angle(P(s.shoulder), P(s.elbow), P(s.wrist), aspect);
      const a = ema(k);
      // The hands stay on the floor and the head goes down: a rep only counts with the wrist still
      // where it was with straight arms (see Support) and the shoulder at least 0.2 arm lengths
      // lower. Bent over with the hands in the air, bending only the arms moves the hands.
      const posture = hipHigh && piked && handsDown;
      const support = learnSupport(state.support, posture && k > 145, P(s.wrist), P(s.shoulder), armLength(pts, s, aspect));
      const sank = !!support && handStill(support, P(s.wrist), aspect) && P(s.shoulder).y - support.shoulder.y > 0.2 * support.scale;
      const next = { ...base, bodyVisible: true, smooth: a, view, support };
      const down = easy ? 110 : 100;
      return posture ? hysteresis(next, sank ? a : Math.max(a, down), down, 145) : next;
    }
    case 'bridge': {
      // The hips rise toward the ceiling; head-on (camera at head or feet) that is invisible.
      const view = seen;
      const wrong = wrongView(view, 'side');
      if (wrong) return wrong;
      const miss = need([s.shoulder, s.hip, s.knee, s.ankle]);
      if (miss.length) return lost(miss, { view });
      // Lying on the back: shoulders and feet on the floor (their line about level), knees bent and
      // pointing up. Standing and bowing never passes, as shoulders and feet are far apart in height.
      const lying = tilt(P(s.shoulder), P(s.ankle), aspect) < 30 && P(s.knee).y < P(s.hip).y;
      const kneesBent = angle(P(s.hip), P(s.knee), P(s.ankle), aspect) < 130;
      // Hip angle (shoulder–hip–knee): about 120–140° lying, 180° with the body in one line.
      // Mapped to 180 − angle, so "down" = bridged (above 160°, easy "halbe Höhe": above 150°);
      // a rep completes when the hips are lowered again (below 145°, easy 142°).
      const v = ema(180 - angle(P(s.shoulder), P(s.hip), P(s.knee), aspect));
      const next = { ...base, bodyVisible: true, smooth: v, view };
      // The hips themselves must rise: above the shoulder–ankle line (the floor) by more than 0.15
      // torso lengths (easy 0.08; a full bridge about 0.4). Moving the knees, or a hip point that
      // drifts, can open the hip angle as well.
      const [sh, an] = [P(s.shoulder), P(s.ankle)];
      const floorY = Math.abs(an.x - sh.x) < 0.0001 ? avg(sh.y, an.y) : sh.y + ((P(s.hip).x - sh.x) / (an.x - sh.x)) * (an.y - sh.y);
      const lifted = floorY - P(s.hip).y > (easy ? 0.08 : 0.15) * dist(sh, P(s.hip), aspect);
      const down = easy ? 30 : 20;
      return lying && kneesBent ? hysteresis(next, lifted ? v : Math.max(v, down), down, easy ? 38 : 35) : next;
    }
    case 'kneeraises':
    // falls through
    case 'legraises': {
      const hanging = state.exerciseId === 'kneeraises';
      const view = seen;
      // Hanging knee raises only from the side; leg raises lying also head-on (see frontLegRaiseStep).
      const wrong = hanging ? wrongView(view, 'side') : null;
      if (wrong) return wrong;
      if (hanging) {
        // Hanging from the bar: hands well above the shoulders, both knees pulled up (hip angle
        // below 105° on both legs, so marching on the spot with the arms up does not count).
        const miss = need([s.shoulder, s.wrist, s.hip, L.knee, R.knee]);
        if (miss.length) return lost(miss, { view });
        const T = dist(P(s.shoulder), P(s.hip), aspect);
        const hangs = P(s.wrist).y < P(s.shoulder).y - 0.3 * T;
        const k = Math.max(angle(P(s.shoulder), P(s.hip), P(L.knee), aspect), angle(P(s.shoulder), P(s.hip), P(R.knee), aspect));
        const a = ema(k);
        // Hanging, the hands hold the bar and the shoulders hang below them: both stay where they
        // were with straight legs (see Support, within 0.3 torso lengths) while the knees come up.
        // Sitting down on a chair with the arms up, or bowing forward, moves the shoulders.
        const support = learnSupport(state.support, hangs && k > 150, P(s.wrist), P(s.shoulder), T);
        const still = !!support && handStill(support, P(s.wrist), aspect) && dist(P(s.shoulder), support.shoulder, aspect) < 0.3 * support.scale;
        const next = { ...base, bodyVisible: true, smooth: a, view, support };
        return hangs ? hysteresis(next, still ? a : Math.max(a, 105), 105, 150) : next;
      }
      if (view === 'front') return frontLegRaiseStep(state, base, pts, aspect, easy);
      // Lying on the back, torso flat. Normal: straight legs (knee > 140°), hip angle to the ankle
      // from about 180° (legs down) to below 110° (legs up). Easy: bent knees, hip angle to the knee.
      const miss = need(easy ? [s.shoulder, s.hip, s.knee] : [s.shoulder, s.hip, s.knee, s.ankle]);
      if (miss.length) return lost(miss, { view });
      const flat = tilt(P(s.shoulder), P(s.hip), aspect) < 30;
      const straight = easy || angle(P(s.hip), P(s.knee), P(s.ankle), aspect) > 140;
      // Both legs: the far leg too when it is clearly seen, and the lower one counts, so raising one
      // leg only does not count.
      const o = s === L ? R : L;
      const legs = visible(pts, easy ? [o.knee] : [o.knee, o.ankle]) ? [s, o] : [s];
      const a = ema(Math.max(...legs.map((g) => angle(P(s.shoulder), P(s.hip), P(easy ? g.knee : g.ankle), aspect))));
      const next = { ...base, bodyVisible: true, smooth: a, view };
      return flat && straight ? hysteresis(next, a, easy ? 100 : 110, easy ? 145 : 155) : next;
    }
    case 'hollow': {
      const view = seen;
      const wrong = wrongView(view, 'side');
      if (wrong) return wrong;
      const miss = need(easy ? [s.shoulder, s.hip, s.knee] : [s.shoulder, s.hip, s.knee, s.ankle]);
      if (miss.length) return lost(miss, { view });
      // Lying on the back (the face does not point down), shoulders lifted (more than 0.15 torso
      // lengths above the hips, torso flatter than 45°). Normal: straight legs, ankles lifted above
      // the hips, legs flatter than 45°. Easy: knees bent and lifted above the hips.
      const T = dist(P(s.shoulder), P(s.hip), aspect);
      const shouldersUp = P(s.hip).y - P(s.shoulder).y > 0.15 * T && tilt(P(s.hip), P(s.shoulder), aspect) < 45;
      const legs = easy
        ? P(s.knee).y < P(s.hip).y - 0.1 * T
        : angle(P(s.hip), P(s.knee), P(s.ankle), aspect) > 150 &&
          P(s.ankle).y < P(s.hip).y - 0.08 * dist(P(s.hip), P(s.ankle), aspect) &&
          tilt(P(s.hip), P(s.ankle), aspect) < 45;
      return { ...hold(shouldersUp && legs && faceDir(pts, s, aspect) !== 'down'), view };
    }
    case 'superman': {
      const view = seen;
      const wrong = wrongView(view, 'side');
      if (wrong) return wrong;
      const miss = need(easy ? [s.shoulder, s.wrist, s.hip] : [s.shoulder, s.wrist, s.hip, s.knee, s.ankle]);
      if (miss.length) return lost(miss, { view });
      // Lying on the belly (the face does not point up), torso flatter than 35°. Arms stretched
      // forward beyond the head and lifted (wrists above the shoulders, arm line flatter than 50°).
      // Normal also lifts the chest (shoulders > 0.15 torso lengths above the hips) and the straight
      // legs (ankles above the hips). Easy ("nur Arme"): arms only, clearly lifted.
      const T = dist(P(s.shoulder), P(s.hip), aspect);
      const lying = tilt(P(s.shoulder), P(s.hip), aspect) < 35;
      const forward = Math.abs(P(s.wrist).x - P(s.hip).x) > Math.abs(P(s.shoulder).x - P(s.hip).x);
      const armsUp = P(s.wrist).y < P(s.shoulder).y - (easy ? 0.1 * T : 0) && tilt(P(s.shoulder), P(s.wrist), aspect) < 50;
      const chestUp = easy || P(s.hip).y - P(s.shoulder).y > 0.15 * T;
      const legsUp = easy || (P(s.ankle).y < P(s.hip).y && angle(P(s.hip), P(s.knee), P(s.ankle), aspect) > 140);
      return { ...hold(lying && forward && armsUp && chestUp && legsUp && faceDir(pts, s, aspect) !== 'up'), view };
    }
    case 'sideplank': {
      // Seen with chest or back toward the camera, the shoulders are stacked one above the other.
      // From the head or the feet the line through the body cannot be seen; standing sideways the
      // two shoulders overlap. `facing` does not work here (it expects level shoulders); the view
      // comes from rawView: both shoulders far apart in the image (> 0.25 torso lengths) = front.
      const miss = need([L.shoulder, R.shoulder, L.hip, R.hip]);
      if (miss.length || !seen) return lost(miss);
      const view = seen;
      const ms = mid(P(L.shoulder), P(R.shoulder));
      const mh = mid(P(L.hip), P(R.hip));
      const wrong = wrongView(view, 'front');
      if (wrong) return wrong;
      const ends = easy ? [L.knee, R.knee] : [L.ankle, R.ankle];
      const missEnd = need(ends);
      if (missEnd.length) return lost(missEnd, { view });
      const me = mid(P(ends[0]), P(ends[1]));
      // Shoulders stacked (shoulder line steeper than 50°), body straight from shoulders to feet
      // (knees when easy), and the body line slightly raised: 10–45° (knees: 12–55°). Lying on the
      // side on the floor is flatter, standing is steeper.
      const stacked = tilt(P(L.shoulder), P(R.shoulder), aspect) > 50;
      const straight = angle(ms, mh, me, aspect) > (easy ? 150 : 155);
      const t = tilt(ms, me, aspect);
      const raised = easy ? t > 12 && t < 55 : t > 10 && t < 45;
      return { ...hold(stacked && straight && raised), view };
    }
    case 'splitsquat': {
      // Knee angles: head-on the bent front knee points at the camera. Side view only.
      const view = seen;
      const wrong = wrongView(view, 'side');
      if (wrong) return wrong;
      const miss = need([s.shoulder, L.hip, L.knee, L.ankle, R.hip, R.knee, R.ankle]);
      if (miss.length) return lost(miss, { view });
      const kl = angle(P(L.hip), P(L.knee), P(L.ankle), aspect);
      const kr = angle(P(R.hip), P(R.knee), P(R.ankle), aspect);
      // As for squats, the knee angle must come with a real body drop: the hips at least 12 % lower
      // above the front foot than at the top, and the shoulders down with them (see bodyDrop).
      // Moving the arms past the hips drags the hip points, not the shoulders. Frames where a leg
      // point jumped change nothing.
      const steady = !jumping(state.lmSmooth, FRONT_LEG_PARTS);
      const dropped = (k: number, feetY: number) => bodyDrop(state.stand, avg(P(L.hip).y, P(R.hip).y), P(s.shoulder).y, feetY, steady && k > 150, 0.12, n);
      if (easy) {
        // Split squat, both feet on the floor: like lunges, the more bent knee counts. Only in a
        // split stance (feet more than 0.6 shin lengths apart, about level), so lifting a knee while
        // walking or stepping on the spot does not count.
        const shin = Math.max(dist(P(L.knee), P(L.ankle), aspect), dist(P(R.knee), P(R.ankle), aspect));
        const stance = Math.abs(P(L.ankle).x - P(R.ankle).x) * aspect > 0.6 * shin && Math.abs(P(L.ankle).y - P(R.ankle).y) < 0.3 * shin;
        const k = Math.min(kl, kr);
        const a = ema(k);
        const d = dropped(k, Math.max(P(L.ankle).y, P(R.ankle).y));
        const next = { ...base, bodyVisible: true, smooth: a, view, stand: d.stand };
        if (!steady) return next;
        return stance ? hysteresis(next, d.real ? a : Math.max(a, 115), 115, 150, bodyHeight(pts, Math.max(P(L.ankle).y, P(R.ankle).y))) : next;
      }
      // Bulgarian: the rear foot is up on a bench, so its knee stays bent all the time. The front
      // leg is the one with the lower ankle; the rear ankle must be clearly raised (> 0.2 shin lengths),
      // otherwise this is an ordinary lunge.
      const [front, rear] = P(L.ankle).y >= P(R.ankle).y ? [L, R] : [R, L];
      const shin = dist(P(front.knee), P(front.ankle), aspect);
      const raised = P(rear.ankle).y < P(front.ankle).y - 0.2 * shin;
      const k = front === L ? kl : kr;
      const a = ema(k);
      const d = dropped(k, P(front.ankle).y);
      const next = { ...base, bodyVisible: true, smooth: a, view, stand: d.stand };
      if (!steady) return next;
      return raised ? hysteresis(next, d.real ? a : Math.max(a, 105), 105, 150, bodyHeight(pts, P(front.ankle).y)) : next;
    }
    case 'pistol': {
      // One-leg squat. Standing leg = the one with the lower ankle; the free foot must be clearly
      // off the floor (> 0.25 shin lengths above the other) at the bottom, so a normal squat never
      // counts. Easy (sit down on a chair on one leg): less deep.
      const view: BodyView = seen === 'front' ? 'front' : 'side';
      const miss = need(view === 'front' ? FRONT_LEG_PARTS : [s.shoulder, ...FRONT_LEG_PARTS.filter((i) => i !== L.shoulder && i !== R.shoulder)]);
      if (miss.length) return lost(miss, { view });
      const [st, free] = P(L.ankle).y >= P(R.ankle).y ? [L, R] : [R, L];
      const shin = dist(P(st.knee), P(st.ankle), aspect) || 0.0001;
      const lifted = P(free.ankle).y < P(st.ankle).y - 0.25 * shin;
      // As for squats: a real body drop over the standing foot, the shoulders coming down with the
      // hips (see bodyDrop), learned while the standing leg is straight; jumping leg points change nothing.
      const steady = !jumping(state.lmSmooth, FRONT_LEG_PARTS);
      const shoulderY = view === 'front' ? avg(P(L.shoulder).y, P(R.shoulder).y) : P(s.shoulder).y;
      const dropped = (standing: boolean) => bodyDrop(state.stand, avg(P(L.hip).y, P(R.hip).y), shoulderY, P(st.ankle).y, steady && standing, 0.12, n);
      if (view === 'front') {
        // Head-on: hip height above the standing ankle as a share of the player's own standing value
        // (as for squats, learned while the standing thigh is upright).
        const raw = (P(st.ankle).y - avg(P(L.hip).y, P(R.hip).y)) / shoulderWidth(pts, aspect);
        const standing = (P(st.knee).y - avg(P(L.hip).y, P(R.hip).y)) / shin > 0.85;
        const standRef = learnStand(state.standRef, raw, standing && steady, n);
        const h = ema(raw / (standRef ?? STAND_HIP_SW));
        const d = dropped(standing);
        const next = { ...base, bodyVisible: true, smooth: h, view, standRef, stand: d.stand };
        const down = easy ? 0.7 : 0.55;
        if (!steady || (h < down && !lifted)) return next;
        return hysteresis(next, d.real ? h : Math.max(h, down), down, 0.85, bodyHeight(pts, P(st.ankle).y));
      }
      const k = angle(P(st.hip), P(st.knee), P(st.ankle), aspect);
      const a = ema(k);
      const d = dropped(k > 150);
      const next = { ...base, bodyVisible: true, smooth: a, view, stand: d.stand };
      const down = easy ? 100 : 80;
      if (!steady || (a < down && !lifted)) return next;
      return hysteresis(next, d.real ? a : Math.max(a, down), down, 150, bodyHeight(pts, P(st.ankle).y));
    }
    case 'jumpsquats': {
      // A rep = a squat (side: knee below 120°, front: hips below 0.8 of the standing height),
      // then a jump: both feet clearly off the floor (mean ankle more than 0.1 leg lengths above
      // the floor). The floor is the lowest ankle height seen; it follows higher values slowly
      // (2 % per frame), so walking toward or away from the phone does not leave it wrong for long.
      // As for squats, the squat must be a real body drop: the shoulders come down with the hips
      // (see bodyDrop), and frames where a leg point jumped change nothing.
      const view: BodyView = seen === 'front' ? 'front' : 'side';
      const parts = view === 'front' ? FRONT_LEG_PARTS : [s.shoulder, s.hip, s.knee, s.ankle];
      const miss = need(parts);
      if (miss.length) return lost(miss, { view });
      const steady = !jumping(state.lmSmooth, FRONT_LEG_PARTS);
      const ankleY = view === 'front' ? avg(P(L.ankle).y, P(R.ankle).y) : P(s.ankle).y;
      const floor = state.floor === undefined || ankleY > state.floor ? ankleY : state.floor + rate(0.02, n) * (ankleY - state.floor);
      const leg = dist(P(s.hip), P(s.ankle), aspect);
      const airborne = ankleY < floor - 0.1 * leg;
      let deep: boolean;
      let standing: boolean;
      let standRef = state.standRef;
      let thighRef = state.thighRef;
      if (view === 'front') {
        const raw = hipOverAnkles(pts, aspect);
        const drops = thighDrops(pts, aspect);
        thighRef = learnThigh(thighRef, Math.min(...drops), steady && !airborne);
        standing = !airborne && thighStanding(drops, thighRef);
        standRef = learnStand(standRef, raw, standing && steady, n);
        deep = raw / (standRef ?? STAND_HIP_SW) < 0.8;
      } else {
        const k = angle(P(s.hip), P(s.knee), P(s.ankle), aspect);
        standing = !airborne && k > 160;
        deep = k < 120;
      }
      const shoulderY = view === 'front' ? avg(P(L.shoulder).y, P(R.shoulder).y) : P(s.shoulder).y;
      const hipY = view === 'front' ? avg(P(L.hip).y, P(R.hip).y) : P(s.hip).y;
      const d = bodyDrop(state.stand, hipY, shoulderY, ankleY, standing && steady, 0.12, n);
      const next = { ...base, bodyVisible: true, view, floor, standRef, thighRef, stand: d.stand };
      if (!steady) return next;
      // "down" = squatted; the rep completes in the air
      const v = pseudo(deep && d.real, airborne);
      // Rise check (see hysteresis): in the jump hips and shoulders rise above the floor too, so an
      // ankle point jumping up while squatting does not end the rep.
      return hysteresis({ ...next, smooth: v }, v, 45, 135, bodyHeight(pts, floor));
    }
    case 'handstand': {
      const view = seen;
      const wrong = wrongView(view, 'side');
      if (wrong) return wrong;
      const miss = need([s.wrist, s.elbow, s.shoulder, s.hip, s.ankle]);
      if (miss.length) return lost(miss, { view });
      const T = dist(P(s.shoulder), P(s.hip), aspect);
      const armsStraight = angle(P(s.shoulder), P(s.elbow), P(s.wrist), aspect) > 140;
      // Standing on the hands: the hands more than 0.6 arm lengths below the shoulders (the arms
      // carry the body). In a shoulder stand or with the legs up the wall while lying on the back,
      // the hands lie on the floor level with the shoulders.
      const handsDown = P(s.wrist).y - P(s.shoulder).y > 0.6 * armLength(pts, s, aspect);
      if (easy) {
        // Pike hold, feet on a chair: hips clearly above the shoulders (> 0.3 torso lengths), torso
        // steeper than 45°, bent at the hips (< 135°), feet off the floor (above the hands).
        const hipsUp = P(s.hip).y < P(s.shoulder).y - 0.3 * T && tilt(P(s.shoulder), P(s.hip), aspect) > 45;
        const piked = angle(P(s.shoulder), P(s.hip), P(s.ankle), aspect) < 135;
        const feetUp = P(s.ankle).y < P(s.wrist).y - 0.2 * T;
        return { ...hold(armsStraight && handsDown && hipsUp && piked && feetUp), view };
      }
      // Upside down: hands lowest, then shoulders, hips, feet on top; body steeper than 60° and
      // about straight (> 140°, the back may arch against the wall).
      const inverted = P(s.hip).y < P(s.shoulder).y - 0.5 * T && P(s.ankle).y < P(s.hip).y;
      const steep = tilt(P(s.shoulder), P(s.ankle), aspect) > 60;
      const straight = angle(P(s.shoulder), P(s.hip), P(s.ankle), aspect) > 140;
      return { ...hold(armsStraight && handsDown && inverted && steep && straight), view };
    }
    case 'lsit': {
      const view = seen;
      const wrong = wrongView(view, 'side');
      if (wrong) return wrong;
      const miss = need([s.shoulder, s.elbow, s.wrist, s.hip, s.knee, s.ankle]);
      if (miss.length) return lost(miss, { view });
      // Torso upright (> 55°), arms straight (> 140°) with the hands beside the hips (not more than
      // 0.25 torso lengths above them), and the feet off the floor: above the hands by more than
      // 0.1 torso lengths (sitting on the floor with straight legs, feet and hands are level).
      // Normal: straight legs (> 150°) about level (< 25°). Easy (tuck): knees pulled up (hip angle < 100°).
      const T = dist(P(s.shoulder), P(s.hip), aspect);
      const upright = tilt(P(s.shoulder), P(s.hip), aspect) > 55;
      // The hands carry the body beside the hips: not more than 0.35 torso lengths below them either
      // (sitting on a chair with the arms hanging down beside it is no L-sit).
      const arms = angle(P(s.shoulder), P(s.elbow), P(s.wrist), aspect) > 140 && P(s.wrist).y > P(s.hip).y - 0.25 * T && P(s.wrist).y < P(s.hip).y + 0.35 * T;
      const feetUp = P(s.ankle).y < P(s.wrist).y - 0.1 * T;
      const legs = easy
        ? angle(P(s.shoulder), P(s.hip), P(s.knee), aspect) < 100
        : angle(P(s.hip), P(s.knee), P(s.ankle), aspect) > 150 && tilt(P(s.hip), P(s.ankle), aspect) < 25;
      return { ...hold(upright && arms && feetUp && legs), view };
    }
    case 'calves': {
      // The heel rises over the toes: only seen from the side.
      const view = seen;
      const wrong = wrongView(view, 'side');
      if (wrong) return wrong;
      const miss = need([s.shoulder, s.hip, s.knee, s.ankle, s.heel, s.toe]);
      if (miss.length) return lost(miss, { view });
      // Standing upright with straight legs (squatting on the toes does not count). Lift = how far
      // the heel is above the toes, in foot lengths: flat about 0, on the toes about 0.3–0.4.
      const upright = tilt(P(s.shoulder), P(s.hip), aspect) > 60 && angle(P(s.hip), P(s.knee), P(s.ankle), aspect) > 150;
      const foot = dist(P(s.heel), P(s.toe), aspect) || 0.0001;
      const lift = ema((P(s.toe).y - P(s.heel).y) / foot);
      // The whole body rises with the heels: hips and shoulders higher above the toes than with the
      // heels down (learned on flat frames, image units), by more than 0.1 foot lengths (easy 0.07;
      // a full raise about 0.2). Lifting one heel by bending the knee, or a heel point that
      // jumps, leaves the body where it is.
      const toeY = P(s.toe).y;
      const h = { hip: toeY - P(s.hip).y, shoulder: toeY - P(s.shoulder).y };
      const old = state.stand;
      const k = rate(0.3, n);
      const stand = upright && lift < 0.1 ? (old ? { hip: old.hip + k * (h.hip - old.hip), shoulder: old.shoulder + k * (h.shoulder - old.shoulder) } : h) : old;
      const min = (easy ? 0.07 : 0.1) * foot;
      const rose = !!stand && h.hip - stand.hip > min && h.shoulder - stand.shoulder > min;
      const v = pseudo(lift > (easy ? 0.22 : 0.28) && rose, lift < 0.1);
      const next = { ...base, bodyVisible: true, smooth: lift, view, stand };
      return upright ? hysteresis(next, v, 45, 135) : next;
    }
    default:
      return pts.length ? base : { ...base, bodyVisible: false, inPosition: false };
  }
}

/** Progress in the exercise's own unit: reps, or whole seconds for holds and presence mode. */
export const scanAmount = (s: ScanState) =>
  s.exerciseId === PRESENCE || SCANNABLE[s.exerciseId]?.kind === 'hold' ? Math.floor(s.holdMs / 1000) : s.reps;
