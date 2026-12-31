// What moves in the guide, and when. Somebody who knows it taps through quickly,
// so a step never waits for the one before: everything goes on from where it is.
// Lengths are in halves of the ball's room on the table, angles in radians.

export const STEPS = 3;
const TAU = Math.PI * 2;
/** Where the phone sets off, seen from above. After the flip it starts on the other side. */
export const FIRST_FROM = 0.42;
export const SECOND_FROM = -1.9;
/** How long one step takes to become the next. */
export const HANDOVER = 0.45;
/** When the ball drops onto the table in the beginning, and when it lies there. Before that the page is dark, and the words come (guide.css). */
const DROPS = 0.8;
export const LANDED = 2.1;
/** What is shown of each step when somebody wants less motion. */
const STILL = [3, 7.4, 6.6];

/** A phone, and the line it leaves. */
export interface Trip {
  from: number;
  turned: number;
  phone: number;
  line: number;
}

export interface Pose {
  table: number;
  ball: number;
  /** How high it is above the table. */
  lift: number;
  /** How far it is flipped. */
  tip: number;
  /** How far around the phone was before the flip and after it. Dots show there. */
  first: number;
  second: number;
  dots: number;
  trips: Trip[];
}

const clamp = (x: number) => Math.min(1, Math.max(0, x));
export const ease = (from: number, to: number, x: number): number => {
  const t = clamp((x - from) / (to - from));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, share: number) => a + (b - a) * share;
/** Evenly, with only a little softness at both ends. */
const calm = (from: number, to: number, x: number) => mix(clamp((x - from) / (to - from)), ease(from, to, x), 0.2);
const isThere = (from: number, to: number, x: number) => ease(from, from + 0.7, x) * (1 - ease(to, to + 0.7, x));

/** `t` seconds into a step. The second and the third start over in the end. */
export function poseAt(step: number, t: number): Pose {
  const pose: Pose = { table: 1, ball: 1, lift: 0, tip: 0, first: 0, second: 0, dots: 1, trips: [] };
  if (step === 0) {
    pose.table = ease(DROPS - 0.1, DROPS + 0.5, t);
    pose.ball = ease(DROPS, DROPS + 0.45, t);
    pose.lift = 2.5 * (1 - clamp((t - DROPS) / (LANDED - DROPS))) ** 3;
  } else if (step === 1) {
    const now = t % 13;
    const turned = (TAU - 0.05) * calm(0.8, 10.8, now);
    pose.first = Math.min(TAU, turned * 1.05);
    pose.dots = 1 - ease(12.1, 12.9, now);
    pose.trips.push({ from: FIRST_FROM, turned, phone: isThere(0.1, 11.6, now), line: 1 - ease(11.6, 12.3, now) });
  } else {
    const now = t % 14.5;
    const flipped = ease(0.7, 3.1, now);
    const turned = 4.4 * calm(4, 11.4, now);
    pose.first = TAU;
    pose.second = turned;
    pose.tip = Math.PI * flipped;
    pose.lift = 0.75 * Math.sin(Math.PI * flipped);
    pose.ball = now > 13.6 ? 1 - ease(13.6, 14.4, now) : t > 14.5 ? ease(0, 0.5, now) : 1;
    pose.trips.push({ from: SECOND_FROM, turned, phone: isThere(3.4, 12, now), line: 1 - ease(12, 12.7, now) });
  }
  return pose;
}

/** On the way from one to the other. A phone does not jump to its new place: it goes, and the next one comes. */
export function between(a: Pose, b: Pose, share: number): Pose {
  if (share >= 1) return b;
  const at = (key: Exclude<keyof Pose, 'trips'>) => mix(a[key], b[key], share);
  const going = a.trips.map((trip) => ({ ...trip, phone: trip.phone * (1 - share), line: trip.line * (1 - share) }));
  return {
    table: at('table'), ball: at('ball'), lift: at('lift'), tip: at('tip'), first: at('first'), second: at('second'), dots: at('dots'),
    trips: [...going.filter(({ phone, line }) => phone > 0.01 || line > 0.01), ...b.trips],
  };
}

export class Motion {
  step = 0;
  private time = 0;
  private left: Pose | undefined;

  constructor(private readonly isCalm = false) {}

  get pose(): Pose {
    if (this.isCalm) return poseAt(this.step, STILL[this.step]);
    const next = poseAt(this.step, this.time);
    return this.left ? between(this.left, next, ease(0, HANDOVER, this.time)) : next;
  }

  /** Seconds. */
  pass(seconds: number): void {
    this.time += seconds;
  }

  next(): void {
    this.left = this.pose;
    this.step = Math.min(STEPS - 1, this.step + 1);
    this.time = 0;
  }
}
