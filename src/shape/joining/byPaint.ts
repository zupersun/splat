// The very last touch to a join, from the paint. Outlines come from small masks
// and are a pixel or two ragged on a phone, so a position may end up 2% of the
// object off. Along the edges of a cube that shows as a pale line, where one
// position paints the top a little way down the side. Here the paint of every
// position is laid over the pictures of the others and moved until it fits.

import { nudge, spread, waysToMove, type Middle } from './fit';
import type { Paint } from '../paint/paint';
import { eyeOf, hullOf, planesApart } from '../positions/planes';
import { viewOf, type Shot, type View } from '../shot';
import type { Points } from '../surface/surface';
import { chain, move, positionOf, solveSystem, STILL, turn, undo, type Motion, type Vec3 } from '../vec';

/** The rough shape of one position and its colours, with the object as it lay there. */
export interface Skin {
  points: Points;
  paint: Paint;
}

/** Pictures of each position, spread evenly, and how large. */
const PICTURES = 8;
const PIXELS = 192;
/** Points of each position that are compared. */
const POINTS = 1200;
/** The average of a patch is taken out, so that light does not count. This is its size, in reaches. */
const PATCH = 0.12;
/** What brightness counts for, against tint. Shadows and shine change it from picture to picture. */
const BRIGHTNESS = 0.3;
/** Differences larger than this, in logarithms, are more likely a mismatch. */
const ODD = 0.25;
const ROUNDS = 6;
const LARGEST_STEP = 0.05;
/**
 * Outlines that fit each other better than this, in reaches, place an object better than its paint does. The true
 * outlines of 21 test scans stayed below 0.0035. Those of the app's own model were above 0.004 in 17 of 20.
 */
const CLEAN = 0.004;
/** The share by which the paint has to fit better afterwards. With less, the truth was as far off as before. */
const CLEARLY = 0.02;
/** What the outlines count for against the paint, when their planes are one reach apart. */
const OUTLINES = 1e-4;
/** Outlines never agree better than this, in reaches. */
const FINEST = 0.002;
/** Holds the object in ways that neither says anything about, as a share of what the outlines count for. */
const HOLD = 0.01;
/** Surfaces seen more slanted than this are too smeared. */
const SLANTED = 0.25;
/** Pixels this close to the outline may show what is behind the object, and outline values from which on they do not. */
const EDGE = 2;
const ON = 200;
/** Added before taking logarithms, so that black stays finite. */
const DARK = 0.03;
/** Tiles across a picture when looking for what is in front. */
const TILES = 32;
/** How far behind the nearest point in its tile a point may be, in reaches. */
const BEHIND = 0.12;
/** With fewer points in common, two positions have nothing to say to each other. */
const FEWEST = 50;

const LOG = Float32Array.from({ length: 256 }, (_, v) => Math.log(v / 255 + DARK));

/** Some points of one position, where the object lay in the first. */
interface Spots {
  count: number;
  at: Float32Array;
  facing: Float32Array;
  /** Logarithms, with brightness turned down. */
  colour: Float32Array;
  patch: Int32Array;
  patches: number;
}

/** What one picture shows of the spots: how much each counts, its colour, and what each way to move does to that. */
interface Seen {
  weight: Float32Array;
  colour: Float32Array;
  slopes: Float32Array;
}

/** What two positions say about how they lie to each other: a least-squares fit, what counted in it, and how badly their paint fits now. */
interface Pair {
  A: Float64Array;
  g: Float64Array;
  weight: number;
  off: number;
  count: number;
}

/**
 * For every position, the motion to apply to the object before its cameras look at it, as in lineUpDetails.
 * `positions` have their cameras in place already, and `motions` take their skins there. `sure` is how sure the
 * outlines are of each way to move, and `ragged` how badly those of one position fit each other, see raggedness.
 */
export function lineUpPaint(positions: Shot[][], skins: Skin[], motions: Motion[], middle: Middle, sure: Float64Array, ragged: number): Motion[] {
  const still = positions.map(() => STILL);
  if (ragged < CLEAN) return still;
  const spots = skins.map((skin, k) => spotsOn(skin, motions[k], middle));
  const views = positions.map((shots) => spread(shots.length, PICTURES).map((i) => viewOf(shots[i], Math.min(PIXELS, shots[i].size))));
  const front = views.map((some) => some.map((view) => nearest(spots, view)));
  const ways = waysToMove(middle.up);
  const n = (positions.length - 1) * ways.length;
  const most = Math.max(...spots.map(({ count }) => count));
  const seen: Seen = { weight: new Float32Array(most), colour: new Float32Array(most * 3), slopes: new Float32Array(most * 18) };
  const held = outlinePull(sure, n, ragged);
  const total = new Float64Array(n);
  let found = still;
  let before = 0;
  let after = 0;
  for (let round = 0; round <= ROUNDS; round++) {
    const [A, g] = [new Float64Array(n * n), new Float64Array(n)];
    let all = 0;
    let off = 0;
    for (let k = 0; k < spots.length; k++) {
      for (let j = 0; j < views.length; j++) {
        if (j === k) continue;
        const pair: Pair = { A: new Float64Array(36), g: new Float64Array(6), weight: 0, off: 0, count: 0 };
        const moved = chain(found[j], undo(found[k]));
        views[j].forEach((view, v) => {
          const camera = { ...view.camera, ...chain(view.camera, moved) };
          look(spots[k], { ...view, camera }, front[j][v], middle, ways, seen);
          compare(spots[k], seen, pair);
        });
        if (pair.count < FEWEST) continue;
        all += pair.weight;
        off += pair.off;
        spreadOver(A, g, n, pair, (j - 1) * 6, (k - 1) * 6);
      }
    }
    if (!all) break;
    after = off / all;
    if (!round) before = after;
    if (round === ROUNDS) break;
    for (let a = 0; a < n * n; a++) A[a] = A[a] / all + held[a];
    for (let a = 0; a < n; a++) {
      g[a] /= all;
      for (let b = 0; b < n; b++) g[a] -= held[a * n + b] * total[b];
    }
    const by = solveSystem(A, g).map((v) => Math.max(-LARGEST_STEP, Math.min(LARGEST_STEP, v)));
    for (let a = 0; a < n; a++) total[a] += by[a];
    found = found.map((motion, k) => (k ? nudge(motion, middle, ways, by, (k - 1) * 6) : motion));
  }
  return after < before * (1 - CLEARLY) ? found : still;
}

/** How badly the outlines of one position fit each other, in reaches: the middle one of all positions. Nothing moved in between, so that is how ragged they are. */
export function raggedness(positions: Shot[][], middle: Middle): number {
  const off = positions.flatMap((shots) => {
    const eyes = spread(shots.length, PICTURES).map((i) => eyeOf(shots[i].camera, STILL, hullOf(shots[i])));
    return planesApart(eyes, eyes, middle) ?? [];
  });
  return off.sort((a, b) => a - b)[off.length >> 1] ?? FINEST;
}

/** What the outlines pull with. The less they fit each other, the less they count. */
function outlinePull(sure: Float64Array, n: number, ragged: number): Float64Array {
  let usual = 0;
  for (let a = 0; a < n; a++) usual += sure[a * n + a] / n;
  const pull = OUTLINES / Math.max(FINEST, ragged) ** 2;
  return sure.map((v, i) => pull * ((usual ? v / usual : 0) + (i % (n + 1) ? 0 : HOLD)));
}

/** Two positions only say how they lie to each other: moving one is as good as moving the other back. */
function spreadOver(A: Float64Array, g: Float64Array, n: number, pair: Pair, j: number, k: number): void {
  for (let a = 0; a < 6; a++) {
    if (j >= 0) g[j + a] += pair.g[a];
    if (k >= 0) g[k + a] -= pair.g[a];
    for (let b = 0; b < 6; b++) {
      const v = pair.A[a * 6 + b];
      if (j >= 0) A[(j + a) * n + j + b] += v;
      if (k >= 0) A[(k + a) * n + k + b] += v;
      if (j < 0 || k < 0) continue;
      A[(j + a) * n + k + b] -= v;
      A[(k + a) * n + j + b] -= v;
    }
  }
}

function spotsOn({ points, paint }: Skin, motion: Motion, { centre, reach }: Middle): Spots {
  const filmed: number[] = [];
  for (let i = 0; i < points.count; i++) if (paint.filmed[i]) filmed.push(i);
  const some = spread(filmed.length, POINTS).map((i) => filmed[i]);
  const spots: Spots = { count: some.length, at: new Float32Array(some.length * 3), facing: new Float32Array(some.length * 3), colour: new Float32Array(some.length * 3), patch: new Int32Array(some.length), patches: 0 };
  const known = new Map<string, number>();
  some.forEach((i, j) => {
    const part = (list: Float32Array) => [list[i * 3], list[i * 3 + 1], list[i * 3 + 2]] as Vec3;
    const place = move(motion, part(points.at));
    spots.at.set(place, j * 3);
    spots.facing.set(turn(motion.R, part(points.facing)), j * 3);
    const log = part(paint.colour).map((v) => Math.log(v + DARK));
    const dimmed = ((log[0] + log[1] + log[2]) / 3) * (1 - BRIGHTNESS);
    spots.colour.set(log.map((v) => v - dimmed), j * 3);
    const key = place.map((v, a) => Math.floor((v - centre[a]) / (PATCH * reach))).join();
    if (!known.has(key)) known.set(key, known.size);
    spots.patch[j] = known.get(key)!;
  });
  spots.patches = known.size;
  return spots;
}

/** How far the nearest point is in every tile of a picture, from the points of all positions together. */
function nearest(spots: Spots[], { camera: { R, t, f, cx, cy }, size }: View): Float32Array {
  const front = new Float32Array(TILES * TILES).fill(Infinity);
  for (const { count, at } of spots) {
    for (let i = 0; i < count; i++) {
      const x = at[i * 3];
      const y = at[i * 3 + 1];
      const z = at[i * 3 + 2];
      const d = R[6] * x + R[7] * y + R[8] * z + t[2];
      if (d <= 0) continue;
      const a = Math.floor((((f * (R[0] * x + R[1] * y + R[2] * z + t[0])) / d + cx) / size) * TILES);
      const b = Math.floor((((f * (R[3] * x + R[4] * y + R[5] * z + t[1])) / d + cy) / size) * TILES);
      if (a >= 0 && b >= 0 && a < TILES && b < TILES && d < front[b * TILES + a]) front[b * TILES + a] = d;
    }
  }
  return front;
}

// As in paint.ts, the functions below make and take apart no lists for every point.

function look(spots: Spots, { camera, size, rgb, outline }: View, front: Float32Array, { reach, centre }: Middle, ways: ReturnType<typeof waysToMove>, seen: Seen): void {
  const { R, t, f, cx, cy } = camera;
  const from = positionOf(camera);
  const row = size * 3;
  for (let i = 0; i < spots.count; i++) {
    seen.weight[i] = 0;
    const x = spots.at[i * 3];
    const y = spots.at[i * 3 + 1];
    const z = spots.at[i * 3 + 2];
    const dx = from[0] - x;
    const dy = from[1] - y;
    const dz = from[2] - z;
    const square = (dx * spots.facing[i * 3] + dy * spots.facing[i * 3 + 1] + dz * spots.facing[i * 3 + 2]) / Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (square < SLANTED) continue;
    const X = R[0] * x + R[1] * y + R[2] * z + t[0];
    const Y = R[3] * x + R[4] * y + R[5] * z + t[1];
    const d = R[6] * x + R[7] * y + R[8] * z + t[2];
    const u = (f * X) / d + cx - 0.5;
    const v = (f * Y) / d + cy - 0.5;
    const a = Math.floor(u);
    const b = Math.floor(v);
    if (a < EDGE || b < EDGE || a >= size - EDGE - 1 || b >= size - EDGE - 1) continue;
    const q = b * size + a;
    if (outline[q] < ON || outline[q - EDGE] < ON || outline[q + EDGE] < ON || outline[q - EDGE * size] < ON || outline[q + EDGE * size] < ON) continue;
    if (d > front[Math.floor((b / size) * TILES) * TILES + Math.floor((a / size) * TILES)] + BEHIND * reach) continue;
    seen.weight[i] = square;
    // Seen from the camera, turning the object is turning the point around its centre.
    const rx = x - centre[0];
    const ry = y - centre[1];
    const rz = z - centre[2];
    for (let k = 0; k < 3; k++) {
      const e = q * 3 + k;
      seen.colour[i * 3 + k] = between(rgb, e, row, u - a, v - b);
      const across = (between(rgb, e + 3, row, u - a, v - b) - between(rgb, e - 3, row, u - a, v - b)) / 2;
      const down = (between(rgb, e + row, row, u - a, v - b) - between(rgb, e - row, row, u - a, v - b)) / 2;
      const toX = (across * f) / d;
      const toY = (down * f) / d;
      const toZ = -(toX * X + toY * Y) / d;
      const gx = toX * R[0] + toY * R[3] + toZ * R[6];
      const gy = toX * R[1] + toY * R[4] + toZ * R[7];
      const gz = toX * R[2] + toY * R[5] + toZ * R[8];
      for (let w = 0; w < 6; w++) {
        const axis = ways[w].axis;
        seen.slopes[i * 18 + k * 6 + w] = ways[w].turns
          ? (gz * ry - gy * rz) * axis[0] + (gx * rz - gz * rx) * axis[1] + (gy * rx - gx * ry) * axis[2]
          : (gx * axis[0] + gy * axis[1] + gz * axis[2]) * reach;
      }
    }
    dim(seen.colour, i * 3, 1);
    for (let w = 0; w < 6; w++) dim(seen.slopes, i * 18 + w, 6);
  }
}

/** Turns the brightness of a colour down, whose three parts lie `apart`. */
function dim(values: Float32Array, i: number, apart: number): void {
  const by = ((values[i] + values[i + apart] + values[i + apart * 2]) / 3) * (1 - BRIGHTNESS);
  values[i] -= by;
  values[i + apart] -= by;
  values[i + apart * 2] -= by;
}

function between(rgb: Uint8ClampedArray, i: number, row: number, fx: number, fy: number): number {
  return (LOG[rgb[i]] * (1 - fx) + LOG[rgb[i + 3]] * fx) * (1 - fy) + (LOG[rgb[i + row]] * (1 - fx) + LOG[rgb[i + row + 3]] * fx) * fy;
}

/** Adds what one picture says of how its position should move, once the average of every patch is taken out. */
function compare({ count, colour, patch, patches }: Spots, seen: Seen, pair: Pair): void {
  const sums = new Float64Array(patches * 21);
  const weights = new Float64Array(patches);
  for (let i = 0; i < count; i++) {
    const w = seen.weight[i];
    if (!w) continue;
    const p = patch[i];
    weights[p] += w;
    for (let k = 0; k < 3; k++) sums[p * 21 + k] += w * (colour[i * 3 + k] - seen.colour[i * 3 + k]);
    for (let s = 0; s < 18; s++) sums[p * 21 + 3 + s] += w * seen.slopes[i * 18 + s];
  }
  const slope = new Float64Array(6);
  for (let i = 0; i < count; i++) {
    if (!seen.weight[i]) continue;
    const p = patch[i];
    pair.count++;
    for (let k = 0; k < 3; k++) {
      const off = colour[i * 3 + k] - seen.colour[i * 3 + k] - sums[p * 21 + k] / weights[p];
      const w = seen.weight[i] / (1 + (off / ODD) ** 2);
      pair.weight += seen.weight[i];
      pair.off += w * off * off;
      for (let a = 0; a < 6; a++) slope[a] = seen.slopes[i * 18 + k * 6 + a] - sums[p * 21 + 3 + k * 6 + a] / weights[p];
      for (let a = 0; a < 6; a++) {
        pair.g[a] += w * slope[a] * off;
        for (let b = 0; b < 6; b++) pair.A[a * 6 + b] += w * slope[a] * slope[b];
      }
    }
  }
}
