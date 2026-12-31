// Recognises an object that is one flat sheet, such as a poster, and works out
// where it is in every picture. The usual way finds the cameras from the depth
// of the room, and a wall has none: it folded a test poster in two. But any two
// pictures of a flat thing are stretched copies of each other, and that can be
// worked out from the thing alone, wherever it hangs or lies.

import { rollAt, uprightAxes } from '../../capture/motion';
import { lookAlikes, type ObjectFeatures } from './features';
import { windowAround, type Outline } from '../shot';
import { add, cross, dice, dot, length, multiply, normalize, scale, solveSystem, turn, type Mat3, type Vec3 } from '../vec';

export interface Flat {
  /** `H` takes a spot on the sheet, as [right, down, 1], to pixels of the picture as it was given to the solver. */
  views: { picture: number; H: Mat3 }[];
  /** Pixels of the pictures that the views count in. */
  width: number;
  height: number;
  /** Pictures of the object that do not show this side. Mostly blurred ones, or many when the back was filmed too. */
  others: number;
}

type Pair = [x: number, y: number, u: number, v: number];

/** Pictures tried first, spread over the scan. Most objects are ruled out by these. */
const SAMPLE = 8;
/** Of these pictures, and later of all, so many must show the same sheet. The rest may be blurred. */
const MOST = 0.7;
/** How much of the outlines must overlap after stretching one picture onto the other. */
const SAME_OUTLINE = 0.92;
/** Pixels that a spot may be off. */
const OFF = 3;
const ENOUGH = 12;
const TRIES = 400;
/** Degrees between the outermost cameras. Seen from one side only, everything looks flat. */
const SPREAD = 20;

/** `ups` says for each picture where up is as its camera saw it. */
export function findFlat(features: (ObjectFeatures | null)[], outlines: (Outline | null)[], width: number, height: number, ups: (Vec3 | undefined)[] = []): Flat | null {
  const usable = features.flatMap((f, i) => (f && outlines[i] && f.n >= ENOUGH ? [i] : []));
  if (usable.length < SAMPLE) return null;
  const between = (from: number, to: number): Mat3 | null => {
    const [a, b] = [features[from]!, features[to]!];
    const H = stretch(lookAlikes(a, b).map((m): Pair => [a.x[m.a], a.y[m.a], b.x[m.b], b.y[m.b]]));
    return H && overlap(outlines[from]!, outlines[to]!, H, width, height) >= SAME_OUTLINE ? H : null;
  };
  // The picture that the others are compared with. One from the middle of a sweep sees most.
  const sample = Array.from({ length: SAMPLE }, (_, i) => usable[Math.floor(((i + 0.5) * usable.length) / SAMPLE)]);
  const first = [4, 2, 6].map((i) => sample[i]).find((from) => sample.filter((to) => to === from || between(from, to)).length >= SAMPLE * MOST);
  if (first === undefined) return null;

  const found = new Map<number, Mat3>([[first, [1, 0, 0, 0, 1, 0, 0, 0, 1]]]);
  for (const i of usable) {
    if (i === first) continue;
    const H = between(first, i);
    if (H) found.set(i, H);
  }
  if (found.size < usable.length * MOST) return null;

  const window = windowAround(outlines[first]!, width);
  if (!window) return null;
  const { sheet, spread } = layFlat([...found.values()], window.box, width, height, ups[first]);
  if (spread < SPREAD) return null;
  return { width, height, others: outlines.filter(Boolean).length - found.size, views: [...found].sort(([a], [b]) => a - b).map(([picture, H]) => ({ picture, H: multiply(H, sheet) })) };
}

/** The stretch that takes most of the first spots onto the second, or null when few agree. All in pixels. */
export function stretch(pairs: Pair[], tries = TRIES): Mat3 | null {
  if (pairs.length < ENOUGH) return null;
  const random = dice(pairs.length);
  const agreeing = (H: Mat3, off: number) => pairs.filter(([x, y, u, v]) => {
    const [a, b, w] = turn(H, [x, y, 1]);
    return w > 0 && Math.hypot(a / w - u, b / w - v) < off;
  });
  let best: Pair[] = [];
  for (let i = 0; i < tries; i++) {
    const four = Array.from({ length: 4 }, () => pairs[Math.floor(random() * pairs.length)]);
    if (new Set(four).size < 4) continue;
    const H = fitStretch(four);
    const agree = H && agreeing(H, OFF);
    if (agree && agree.length > best.length) best = agree;
  }
  let H: Mat3 | null = null;
  for (let round = 0; round < 4 && best.length >= ENOUGH; round++) {
    H = fitStretch(best);
    if (!H) return null;
    best = agreeing(H, OFF);
  }
  return best.length >= ENOUGH ? H : null;
}

/** Least squares, in coordinates of about size 1 so that the numbers stay exact. */
function fitStretch(pairs: Pair[]): Mat3 | null {
  const size = (k: number) => {
    const values = pairs.map((p) => p[k]);
    const middle = values.reduce((a, b) => a + b) / values.length;
    return { middle, spread: Math.max(...values.map((v) => Math.abs(v - middle))) || 1 };
  };
  const [X, Y, U, V] = [0, 1, 2, 3].map(size);
  const A = new Float64Array(64);
  const b = new Float64Array(8);
  const equation = (row: number[], right: number) => {
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) A[r * 8 + c] += row[r] * row[c];
      b[r] += row[r] * right;
    }
  };
  for (const pair of pairs) {
    const [x, y, u, v] = [X, Y, U, V].map(({ middle, spread }, k) => (pair[k] - middle) / spread);
    equation([x, y, 1, 0, 0, 0, -u * x, -u * y], u);
    equation([0, 0, 0, x, y, 1, -v * x, -v * y], v);
  }
  const h = solveSystem(A, b);
  if (!h.every(Number.isFinite)) return null;
  const before = [1 / X.spread, 0, -X.middle / X.spread, 0, 1 / Y.spread, -Y.middle / Y.spread, 0, 0, 1];
  const after = [U.spread, 0, U.middle, 0, V.spread, V.middle, 0, 0, 1];
  return multiply(after, multiply([...h, 1], before));
}

/** Shared by both outlines, as a share of what either covers, after stretching the second onto the first. */
function overlap(a: Outline, b: Outline, H: Mat3, width: number, height: number): number {
  const window = windowAround(a, width);
  if (!window) return 0; // Too small to say.
  const { x, y, size } = window;
  const STEPS = 60;
  let [both, either] = [0, 0];
  for (let j = 0; j < STEPS; j++) {
    for (let i = 0; i < STEPS; i++) {
      const at: Vec3 = [x + ((i + 0.5) * size) / STEPS, y + ((j + 0.5) * size) / STEPS, 1];
      const [u, v, w] = turn(H, at);
      const [inA, inB] = [on(a, at[0] / width, at[1] / height), w > 0 ? on(b, u / w / width, v / w / height) : null];
      if (inA === null || inB === null) continue; // Beyond the edge of a picture.
      if (inA || inB) either++;
      if (inA && inB) both++;
    }
  }
  return either ? both / either : 0;
}

/** Null outside the picture. `x` and `y` run from 0 to 1. */
function on({ mask, width, height }: Outline, x: number, y: number): boolean | null {
  const [u, v] = [Math.floor(x * width), Math.floor(y * height)];
  return u < 0 || v < 0 || u >= width || v >= height ? null : mask[v * width + u] >= 128;
}

/** Lenses to try, as shares of the picture's longer side. Phones film with about 0.8. */
const LENSES = [0.7, 0.74, 0.78, 0.82, 0.86, 0.9, 0.95];
const USUAL_LENS = 0.8;
const LENS_VARIES = 0.08;
/** Counts a lens that is LENS_VARIES from the usual one as much as sides that are this unequal. */
const LENS_MATTERS = 1e-5;
/** Seen from more or less above, a small sway of the phone changes where up is by a lot. Then it only says which edge of the picture is the upper one. It is the sine of 25 degrees. */
const STEEP = 0.42;
const QUARTER = Math.PI / 2;
/** Degrees that the sheet may lean away from the first camera. */
const MOST_LEAN = 70;

/**
 * How the sheet leans in the first picture. With the right answer, a square on
 * it is a square in front of every camera. `spread` is the angle between the
 * outermost cameras, in degrees. `up` keeps it upright when the phone was not.
 */
function layFlat(stretches: Mat3[], box: { left: number; top: number; right: number; bottom: number }, width: number, height: number, up: Vec3 = [0, -1, 0]): { sheet: Mat3; spread: number } {
  const longer = Math.max(width, height);
  const setUp = ([a, b, lens]: number[]) => {
    const f = lens * longer;
    const K = [f, 0, width / 2, 0, f, height / 2, 0, 0, 1];
    const back = [1 / f, 0, -width / 2 / f, 0, 1 / f, -height / 2 / f, 0, 0, 1];
    const facing = normalize([a, b, 1]);
    const middle = turn(back, [(box.left + box.right) / 2, (box.top + box.bottom) / 2, 1]);
    // Right in the picture, turned back by as much as the phone was rolled there.
    const steep = length(cross(up, normalize(middle))) < STEEP;
    const roll = steep ? Math.round(rollAt(up, middle) / QUARTER) * QUARTER : rollAt(up, middle);
    const level: Vec3 = [...uprightAxes(roll).right, 0];
    const right = normalize(add(level, scale(facing, -dot(level, facing))));
    const down = cross(facing, right);
    const sheet = [right[0], down[0], middle[0], right[1], down[1], middle[1], right[2], down[2], middle[2]];
    return { K, back, sheet };
  };
  /** Per picture: right, down and middle of the sheet as that camera has them. */
  const seen = (guess: number[]) => {
    const { K, back, sheet } = setUp(guess);
    return stretches.map((H) => {
      const m = multiply(back, multiply(H, multiply(K, sheet)));
      return [[m[0], m[3], m[6]], [m[1], m[4], m[7]], [m[2], m[5], m[8]]] as [Vec3, Vec3, Vec3];
    });
  };
  const badness = (guess: number[]) => {
    let sum = 0;
    for (const [right, down] of seen(guess)) {
      const [a, b] = [dot(right, right), dot(down, down)];
      sum += ((a - b) ** 2 + 4 * dot(right, down) ** 2) / (a + b) ** 2;
    }
    return sum / stretches.length + LENS_MATTERS * ((guess[2] - USUAL_LENS) / LENS_VARIES) ** 2;
  };
  let best = { guess: [0, 0, USUAL_LENS], bad: Infinity };
  const tryOut = (guess: number[]) => {
    const bad = badness(guess);
    if (bad < best.bad) best = { guess, bad };
  };
  for (const lens of LENSES) {
    for (let lean = 0; lean <= MOST_LEAN; lean += 5) {
      const steps = lean ? 24 : 1;
      const reach = Math.tan((lean * Math.PI) / 180);
      for (let i = 0; i < steps; i++) tryOut([reach * Math.cos((i / steps) * 2 * Math.PI), reach * Math.sin((i / steps) * 2 * Math.PI), lens]);
    }
  }
  for (let step = 0.08; step > 1e-4; ) {
    const { guess, bad } = best;
    for (const [k, by] of [[0, 1], [1, 1], [2, 0.3]]) for (const sign of [-1, 1]) tryOut(guess.map((v, i) => (i === k ? v + sign * by * step : v)));
    if (best.bad === bad) step /= 2;
  }

  const directions = seen(best.guess).map(([right, down, middle]) => {
    const facing = cross(right, down);
    // Towards the camera, in the sheet's own axes.
    return normalize([-dot(middle, normalize(right)), -dot(middle, normalize(down)), -dot(middle, normalize(facing))]);
  });
  let spread = 0;
  for (const a of directions) for (const b of directions) spread = Math.max(spread, (Math.acos(Math.max(-1, Math.min(1, dot(a, b)))) * 180) / Math.PI);
  const { K, sheet } = setUp(best.guess);
  return { sheet: multiply(K, sheet), spread };
}
