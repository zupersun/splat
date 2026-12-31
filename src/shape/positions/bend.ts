// Where the phone moved fast, a chain of pictures that share little of the room
// may be bent: every two neighbours fit, and yet the last one is several degrees
// and some percent off. Nothing in the room says so. The object does, because a
// plane through two cameras that touches it has to touch its outline in both
// pictures. So here every camera moves a little by itself, to where the matches
// of the room and the outlines are least off together.

import { solve } from '../cameras/adjust';
import type { SolvedScan } from '../cameras/cameras';
import type { PictureFeatures } from '../cameras/features';
import { tracksOf, type Pair } from '../cameras/mend';
import { middleOf, planesOff, touching, type Eye, type Hull } from './planes';
import { eyeIn, straightRays, type Sight } from './positions';
import { add, length, move, multiply, nearestTo, normalize, positionOf, scale, subtract, transpose, turn, turnAround, type Motion, type Vec3 } from '../vec';

/** Of the spots of the room that two pictures share so many are looked at. More say the same. */
const PER_PAIR = 40;
/** Or fewer, where so many pairs share some that it would be more than this in all. */
const IN_ALL = 4000;
/** Each spot is looked at in up to so many pictures. */
const PER_SPOT = 4;
/** What planes are usually off, in reaches, round after round. The first ones have to reach further. */
const PLANES = [0.03, 0.02, 0.015, ...Array<number>(9).fill(0.01)];
/** Likewise spots of the room, in pixels. */
const PIXELS = 1;
/** All spots together count so many times as much as all planes. With as much, the few across a gap were given up for the outlines. With ten times, halves stayed apart. */
const ROOM = 3;
/** Beyond so many times as much as usual, it is likely a mistake. */
const RAGGED = 3;
/** Three to turn, three to slide. */
const WAYS = 6;
/** To learn how something changes. */
const STEP = 1e-4;
/** No camera moves further at once, in radians and reaches. */
const LARGEST = 0.1;
/** Rounds in which a spot is put where the pictures have it that agree, or one that is wrong pulls it away from all of them. */
const MEET = 3;

const trustIn = (off: number) => 1 / (1 + (off / RAGGED) ** 2) ** 2;

/** The corners of an outline as its camera sees them, and which camera that is. */
interface Seen extends Hull {
  i: number;
}
const eyeAt = ({ rays, cutOff }: Seen, camera: Motion): Eye => {
  const back = transpose(camera.R);
  return { from: positionOf(camera), rays: rays.map((ray) => turn(back, ray)), cutOff };
};
const only = ({ i, rays, cutOff }: Seen, some: number[]): Seen => ({ i, rays: some.map((n) => rays[n]), cutOff: some.map((n) => cutOff[n]) });

/** A spot of the room: the cameras that saw it, and where. */
interface Spot {
  by: number[];
  rays: Vec3[];
  /** Where it was last. */
  place?: Vec3;
}

/** What says how all cameras should move at once: a row for each of the ways of each of them, and of `A` only the half below the diagonal. */
interface Pull {
  A: Float64Array;
  g: Float64Array;
  size: number;
}

/** `shown` are those whose outlines count: they seem to show the object lying in one way. The other cameras only follow the room. */
export function bend(solved: SolvedScan, sights: Sight[], shown: number[], sure: Pair[], features: (PictureFeatures | null)[]): SolvedScan {
  const cameras = solved.cameras.map(({ picture, R, t }) => ({ picture, R, t }));
  const at = new Map(cameras.map(({ picture }, i) => [picture, i]));
  const spots = spotsIn(solved, at, sure, features);
  const eyes = shown.map((n) => eyeIn(sights[n], solved));
  const middle = middleOf(eyes);
  const own = shown.map((n, k): Seen => ({ i: at.get(sights[n].picture)!, rays: eyes[k].rays.map((ray) => turn(sights[n].R, ray)), cutOff: eyes[k].cutOff }));
  const moved = ({ R, t }: Motion, by: ArrayLike<number>): Motion => {
    const about: Vec3 = [by[0], by[1], by[2]];
    const turned = multiply(turnAround(normalize(about), length(about)), R);
    return { R: turned, t: scale(turn(turned, add(positionOf({ R, t }), scale([by[3], by[4], by[5]], middle.reach))), -1) };
  };
  const nudges = Array.from({ length: WAYS }, (_, way) => Array.from({ length: WAYS }, (__, k) => (k === way ? STEP : 0)));
  const size = cameras.length * WAYS;
  const planes = own.length * (own.length - 1);
  /** Nothing is known of a spot but what its pictures say, so three of the numbers say nothing. */
  const inAll = spots.reduce((sum, { by }) => sum + by.length * 2 - 3, 0);
  for (const usual of PLANES) {
    const pull: Pull = { A: new Float64Array(size * size), g: new Float64Array(size), size };
    for (const spot of spots) pullOfSpot(pull, spot, cameras, middle.reach, solved.focal / PIXELS, ROOM / inAll);
    const nudged = cameras.map((camera) => nudges.map((by) => moved(camera, by)));
    own.forEach((first, a) => own.slice(a + 1).forEach((second) => {
      const [p, q] = [cameras[first.i], cameras[second.i]];
      const [here, there] = [eyeAt(first, p), eyeAt(second, q)];
      const planesHere = touching(here, there, middle);
      if (!planesHere) return;
      const [corners, others] = [only(first, planesHere.corners[0]), only(second, planesHere.corners[1])];
      const [near, far] = [eyeAt(corners, p), eyeAt(others, q)];
      const next = [...nudged[first.i].map((camera) => planesOff(eyeAt(corners, camera), far, middle)), ...nudged[second.i].map((camera) => planesOff(near, eyeAt(others, camera), middle))];
      planesHere.off.forEach((value, side) => {
        if (value === null) return;
        const weight = trustIn(value / usual) / usual ** 2 / planes;
        const slopes = next.map((one) => ((one?.[side] ?? value) - value) / STEP);
        const row = (k: number) => (k < WAYS ? first.i * WAYS + k : (second.i - 1) * WAYS + k);
        for (let k = 0; k < slopes.length; k++) {
          pull.g[row(k)] -= weight * slopes[k] * value;
          for (let n = 0; n < slopes.length; n++) if (row(n) <= row(k)) pull.A[row(k) * size + row(n)] += weight * slopes[k] * slopes[n];
        }
      });
    }));
    const { A, g } = pull;
    let sum = 0;
    for (let k = 0; k < size; k++) sum += A[k * (size + 1)];
    for (let k = 0; k < size; k++) A[k * (size + 1)] = A[k * (size + 1)] * 1.001 + (sum / size) * 1e-4;
    if (!solve(A, g, size)) break;
    const by = g.map((v) => Math.max(-LARGEST, Math.min(LARGEST, v)));
    cameras.forEach((camera, i) => Object.assign(camera, moved(camera, by.subarray(i * WAYS, (i + 1) * WAYS))));
  }
  return { ...solved, cameras };
}

type Track = [picture: number, feature: number][];

/** Enough spots for every two pictures that share any, those that most pictures show first. */
function spotsIn({ focal, width, height, lens }: SolvedScan, at: Map<number, number>, sure: Pair[], features: (PictureFeatures | null)[]): Spot[] {
  const rays = features.map((one, i) => (one && at.has(i) ? straightRays(one.room, focal, width, height, lens) : []));
  const count = new Map<string, number>();
  const shared = (p: number, q: number) => count.get(`${Math.min(p, q)} ${Math.max(p, q)}`) ?? 0;
  const spots: Spot[] = [];
  const pairs = sure.filter(({ a, b }) => at.has(a) && at.has(b));
  const enough = Math.min(PER_PAIR, IN_ALL / pairs.length);
  for (const track of tracksOf(pairs).sort((a, b) => b.length - a.length)) {
    if (!track.some(([p], k) => track.slice(k + 1).some(([q]) => shared(p, q) < enough))) continue;
    // Those that share least so far go together. Otherwise the same few always did, and nothing held them to the next few.
    let [some, least]: [Track, number] = [[], Infinity];
    track.forEach((first, k) => track.slice(k + 1).forEach((second) => { if (shared(first[0], second[0]) < least) [some, least] = [[first, second], shared(first[0], second[0])]; }));
    while (some.length < Math.min(PER_SPOT, track.length)) {
      const need = ([p]: Track[number]) => some.reduce((sum, [q]) => sum + (p === q ? -Infinity : 1 / (1 + shared(p, q))), 0);
      some.push(track.reduce((most, one) => (need(one) > need(most) ? one : most)));
    }
    some.forEach(([p], k) => some.slice(k + 1).forEach(([q]) => count.set(`${Math.min(p, q)} ${Math.max(p, q)}`, shared(p, q) + 1)));
    spots.push({ by: some.map(([p]) => at.get(p)!), rays: some.map(([p, feature]) => rays[p][feature]) });
  }
  return spots;
}

/** What one spot says about the cameras that saw it, with its own place left open. */
function pullOfSpot({ A, g, size }: Pull, one: Spot, cameras: Motion[], reach: number, pixels: number, share: number): void {
  const { by, rays, place } = one;
  let spot = place ?? nearestTo(by.map((i) => positionOf(cameras[i])), by.map((i, k) => normalize(turn(transpose(cameras[i].R), rays[k]))));
  const views = by.length;
  /** How the two numbers of each view change with its camera (by 6) and with the spot (by 3), and how far off they are. */
  const ofCamera = new Float64Array(views * 2 * WAYS);
  const ofSpot = new Float64Array(views * 2 * 3);
  const off = new Float64Array(views * 2);
  const weights = new Float64Array(views);
  /** What all views say about the spot. */
  const V = new Float64Array(9);
  const v = new Float64Array(3);
  let I: number[] | null = null;
  for (let round = place ? MEET - 1 : 0; round <= MEET; round++) {
    if (I) spot = subtract(spot, turn(I, [v[0], v[1], v[2]]));
    V.fill(0);
    v.fill(0);
    for (let k = 0; k < views; k++) {
      const { R } = cameras[by[k]];
      const [x, y, z] = move(cameras[by[k]], spot);
      if (!(z > 0)) return;
      off[k * 2] = (x / z - rays[k][0]) * pixels;
      off[k * 2 + 1] = (y / z - rays[k][1]) * pixels;
      weights[k] = trustIn(Math.hypot(off[k * 2], off[k * 2 + 1])) * share;
      for (let row = k * 2; row < k * 2 + 2; row++) {
        const across = pixels / z;
        const [p, q, r] = row % 2 ? [0, across, (-y / z) * across] : [across, 0, (-x / z) * across];
        ofCamera[row * WAYS] = r * y - q * z;
        ofCamera[row * WAYS + 1] = p * z - r * x;
        ofCamera[row * WAYS + 2] = q * x - p * y;
        for (let n = 0; n < 3; n++) {
          ofSpot[row * 3 + n] = p * R[n] + q * R[n + 3] + r * R[n + 6];
          ofCamera[row * WAYS + 3 + n] = -ofSpot[row * 3 + n] * reach;
        }
        for (let n = 0; n < 3; n++) {
          v[n] += weights[k] * ofSpot[row * 3 + n] * off[row];
          for (let m = 0; m < 3; m++) V[n * 3 + m] += weights[k] * ofSpot[row * 3 + n] * ofSpot[row * 3 + m];
        }
      }
    }
    I = inverse(V);
    if (!I) return;
  }
  one.place = spot;
  /** What moving a camera does to the spot, 6 by 3 for each. */
  const W = new Float64Array(views * WAYS * 3);
  for (let row = 0; row < views * 2; row++) {
    const k = row >> 1;
    for (let p = 0; p < WAYS; p++) for (let n = 0; n < 3; n++) W[(k * WAYS + p) * 3 + n] += weights[k] * ofCamera[row * WAYS + p] * ofSpot[row * 3 + n];
  }
  for (let k = 0; k < views; k++) {
    for (let p = 0; p < WAYS; p++) {
      const line = by[k] * WAYS + p;
      const own = (k * WAYS + p) * 3;
      const X = turn(I!, [W[own], W[own + 1], W[own + 2]]);
      g[line] += X[0] * v[0] + X[1] * v[1] + X[2] * v[2];
      for (let row = k * 2; row < k * 2 + 2; row++) {
        const weight = weights[k] * ofCamera[row * WAYS + p];
        g[line] -= weight * off[row];
        for (let q = 0; q <= p; q++) A[line * size + by[k] * WAYS + q] += weight * ofCamera[row * WAYS + q];
      }
      for (let m = 0; m < views; m++) {
        if (by[m] > by[k]) continue;
        for (let q = 0; q < (m === k ? p + 1 : WAYS); q++) {
          const other = (m * WAYS + q) * 3;
          A[line * size + by[m] * WAYS + q] -= X[0] * W[other] + X[1] * W[other + 1] + X[2] * W[other + 2];
        }
      }
    }
  }
}

/** Of 3 by 3 numbers that are the same across the diagonal. Null when nothing says how far away the spot is. */
function inverse(V: Float64Array): number[] | null {
  const [a, b, c, , d, e, , , f] = V;
  const [p, q, r] = [d * f - e * e, c * e - b * f, b * e - c * d];
  const all = a * p + b * q + c * r;
  if (!(all > 1e-12 * a * d * f)) return null;
  return [p, q, r, q, a * f - c * c, b * c - a * e, r, b * c - a * e, a * d - b * b].map((v) => v / all);
}
