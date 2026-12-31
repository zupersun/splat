// How well two resting positions of the object fit together: moved onto each
// other, neither may stick out of the other's outlines or lie in front of its
// measured depths. Brightness is not used, because the light stays with the
// room while the object turns; tint is, a little.

import type { DepthMap } from '../surface/depth';
import { distanceToOutline } from '../grid';
import { MIRROR, ownShare } from '../surface/own';
import type { Paint } from '../paint/paint';
import type { Points } from '../surface/surface';
import { add, chain, dice, levelAxes, move, multiply, positionOf, scale, solveSystem, subtract, turn, turnAround, undo, type Camera, type Motion, type Vec3 } from '../vec';

/** One resting position, thinned out for quick comparing. */
export interface Side {
  centre: Vec3;
  reach: number;
  up: Vec3;
  count: number;
  at: Float32Array;
  facing: Float32Array;
  tint: Float32Array;
  /** Two steps along the surface from every point, to the spots around it where its pattern is compared. */
  steps: Float32Array;
  /** The pattern there, with the average taken out and scaled to length 1. All 0 on plain areas. */
  pattern: Float32Array;
  looks: Look[];
  /** How far its colours are its own and not those of the room, from 0 to 1. Null when it was filmed from too few directions to tell. */
  own: number | null;
}

interface Look {
  camera: Camera;
  from: Vec3;
  size: number;
  /** Pixels to the outline. */
  edge: Float32Array;
  depth: Float32Array;
  agree: Uint8Array;
  tint: Float32Array;
  /** Logarithm of the brightness, so that a change of light is a constant and drops out. */
  light: Float32Array;
}

/** Larger misfits than this, in reaches, count no more. */
const MOST = 0.35;
/** A depth may be off by this much, in reaches. */
const DEPTH_SLACK = 0.05;
/** Tint is only compared where the surface faces the camera at least this squarely. */
const SQUARE = 0.35;
const MOST_TINT = 0.25;
/** Tints this far apart are different colours, which no light explains. Glare on glazing stays below. */
const CLASH = 0.2;
/**
 * Shine and light from the room make a colour paler, by up to this share of the
 * way to grey. The green side of a real cube had tints of 0.09 0.72 0.09 when it
 * stood upright and 0.08 0.63 0.22 when it lay on top, which counted as another
 * green, and so the side that was filmed next to it was left out.
 */
const PALER = 0.3;
const GREY = 1 / 3;
/** Added to a colour before taking shares, so that dark spots have no wild tint. */
const DARK = 0.06;
/** Spots compared around a point, on a square of 4 by 4 with this spacing in reaches. */
const SPOTS = 16;
const SPOT_SPACING = 0.035;
/** Patterns fainter than this are noise. */
const FAINT = 0.05;
/** Pictures that a point's own pattern is averaged from. */
const PATTERN_LOOKS = 3;
/** Until this many patterns were compared, in shares of all, the result leans to "no idea". */
const FEW_PATTERNS = 0.02;

/** What counts besides shape. */
export interface Worth {
  tint: number;
  pattern: number;
}
const SHAPE_ONLY: Worth = { tint: 0, pattern: 0 };

export function sideOf(
  points: Points,
  { colour, filmed }: Paint,
  maps: DepthMap[],
  { centre, reach, up }: { centre: Vec3; reach: number; up: Vec3 },
  wantPoints: number,
  wantLooks: number,
): Side {
  const all: number[] = [];
  filmed.forEach((v, i) => { if (v) all.push(i); });
  const chosen = all.filter((_, i) => (i * 0.618034) % 1 < wantPoints / all.length); // Evenly spread.
  const count = chosen.length;
  const [at, facing, tint] = [new Float32Array(count * 3), new Float32Array(count * 3), new Float32Array(count * 3)];
  chosen.forEach((i, n) => {
    at.set(points.at.subarray(i * 3, i * 3 + 3), n * 3);
    facing.set(points.facing.subarray(i * 3, i * 3 + 3), n * 3);
    setTint(tint, n * 3, colour[i * 3], colour[i * 3 + 1], colour[i * 3 + 2]);
  });
  const n = Math.min(maps.length, wantLooks);
  const { looks: every, own } = knownOf(points, filmed, maps, reach);
  const looks = Array.from({ length: n }, (_, i) => every[Math.floor(((i + 0.5) * maps.length) / n)]);
  return { centre, reach, up, count, at, facing, tint, ...patternsOf(at, facing, every, reach), looks, own };
}

/** The pictures of a position, made ready for comparing, and what they say of its colours. Kept for as long as its points are, because every position is thinned out several times. */
const ready = new WeakMap<Points, Pick<Side, 'looks' | 'own'>>();

function knownOf(points: Points, filmed: Uint8Array, maps: DepthMap[], reach: number): Pick<Side, 'looks' | 'own'> {
  const before = ready.get(points);
  if (before) return before;
  const looks = maps.map(({ view, depth, agree }): Look => {
    const tints = new Float32Array(view.rgb.length);
    for (let q = 0; q < tints.length; q += 3) setTint(tints, q, view.rgb[q] / 255, view.rgb[q + 1] / 255, view.rgb[q + 2] / 255);
    return { camera: view.camera, from: positionOf(view.camera), size: view.size, edge: distanceToOutline(view), depth, agree, tint: tints, light: lightOf(view) };
  });
  for (const look of looks) look.agree = trusted(look, points, reach);
  const known = { looks, own: ownShare(points, maps, reach, filmed) };
  ready.set(points, known);
  return known;
}

/** What two positions of one object say together about whose its colours are. While nobody knows, they are its own. */
function ownOf(sides: Pick<Side, 'own'>[]): number {
  const told = sides.flatMap(({ own }) => (own === null ? [] : [own]));
  return told.length ? told.reduce((sum, own) => sum + own, 0) / told.length : 1;
}

/** Whether what shows on it is mostly the room. Its colours then look the same in every way that its outlines allow, and prove none of them. */
export const mirrors = (sides: Pick<Side, 'own'>[]): boolean => ownOf(sides) < MIRROR;

/**
 * Depths that this position's own surface does not contradict. In a glazed mug
 * many pictures measure the wall too deep, and the right fit then looks worse
 * than an upside down one.
 */
function trusted({ camera: k, size, depth, agree }: Look, { at, count }: Points, reach: number): Uint8Array {
  const out = agree.slice();
  for (let i = 0; i < count; i++) {
    const [x, y, z] = move(k, [at[i * 3], at[i * 3 + 1], at[i * 3 + 2]]);
    const u = Math.floor((k.f * x) / z + k.cx);
    const v = Math.floor((k.f * y) / z + k.cy);
    for (let b = Math.max(0, v - 1); b <= Math.min(size - 1, v + 1); b++) {
      for (let a = Math.max(0, u - 1); a <= Math.min(size - 1, u + 1); a++) if (depth[b * size + a] - z > DEPTH_SLACK * reach) out[b * size + a] = 0;
    }
  }
  return out;
}

function lightOf({ rgb }: DepthMap['view']): Float32Array {
  const out = new Float32Array(rgb.length / 3);
  for (let q = 0; q < out.length; q++) out[q] = Math.log((0.3 * rgb[q * 3] + 0.5 * rgb[q * 3 + 1] + 0.2 * rgb[q * 3 + 2]) / 255 + 0.03);
  return out;
}

/** What the surface around every point looks like, from the pictures that show it best. */
function patternsOf(at: Float32Array, facing: Float32Array, looks: Look[], reach: number): Pick<Side, 'steps' | 'pattern'> {
  const count = at.length / 3;
  const steps = new Float32Array(count * 6);
  const pattern = new Float32Array(count * SPOTS);
  const one = new Float32Array(SPOTS);
  for (let i = 0; i < count; i++) {
    const p: Vec3 = [at[i * 3], at[i * 3 + 1], at[i * 3 + 2]];
    const [a, b] = levelAxes([facing[i * 3], facing[i * 3 + 1], facing[i * 3 + 2]]);
    steps.set([...scale(a, SPOT_SPACING * reach), ...scale(b, SPOT_SPACING * reach)], i * 6);
    const best = looks
      .map((look) => ({ look, square: squareness(look, p, facing, i, reach) }))
      .filter(({ square }) => square > SQUARE)
      .sort((u, v) => v.square - u.square)
      .slice(0, PATTERN_LOOKS);
    const mine = pattern.subarray(i * SPOTS, (i + 1) * SPOTS);
    for (const { look } of best) if (readPattern(look.light, look.size, numbersOf(look.camera), at, steps, i, one)) for (let s = 0; s < SPOTS; s++) mine[s] += one[s] / best.length;
  }
  return { steps, pattern };
}

/** How squarely a picture shows a point: 1 is face on, 0 is not at all. */
function squareness({ camera: k, from, size, depth }: Look, p: Vec3, facing: Float32Array, i: number, reach: number): number {
  const [x, y, z] = move(k, p);
  const [u, v] = [Math.floor((k.f * x) / z + k.cx), Math.floor((k.f * y) / z + k.cy)];
  if (u < 0 || v < 0 || u >= size || v >= size || Math.abs(depth[v * size + u] - z) > DEPTH_SLACK * reach) return 0;
  const [dx, dy, dz] = subtract(from, p);
  return (dx * facing[i * 3] + dy * facing[i * 3 + 1] + dz * facing[i * 3 + 2]) / Math.hypot(dx, dy, dz);
}

/** A camera as the functions below take it: how it is turned, where it is, its focal length, its middle, and where it stands. */
const numbersOf = ({ R, t, f, cx, cy }: Camera, from: Vec3 = [0, 0, 0]) => Float64Array.from([...R, ...t, f, cx, cy, ...from]);

/** Reads the pattern around point `i` from a picture. False when part of it lies outside. */
function readPattern(light: Float32Array, size: number, camera: Float64Array, at: Float32Array, steps: Float32Array, i: number, out: Float32Array): boolean {
  const f = camera[12];
  const p = i * 3;
  const x = at[p];
  const y = at[p + 1];
  const z = at[p + 2];
  const d = camera[6] * x + camera[7] * y + camera[8] * z + camera[11];
  const px = (f * (camera[0] * x + camera[1] * y + camera[2] * z + camera[9])) / d;
  const py = (f * (camera[3] * x + camera[4] * y + camera[5] * z + camera[10])) / d;
  // The spots are so close together that steps along the surface are straight steps in the picture.
  const j = i * 6;
  const ax = steps[j];
  const ay = steps[j + 1];
  const az = steps[j + 2];
  const bx = steps[j + 3];
  const by = steps[j + 4];
  const bz = steps[j + 5];
  const ad = camera[6] * ax + camera[7] * ay + camera[8] * az;
  const bd = camera[6] * bx + camera[7] * by + camera[8] * bz;
  const au = (f * (camera[0] * ax + camera[1] * ay + camera[2] * az) - px * ad) / d;
  const av = (f * (camera[3] * ax + camera[4] * ay + camera[5] * az) - py * ad) / d;
  const bu = (f * (camera[0] * bx + camera[1] * by + camera[2] * bz) - px * bd) / d;
  const bv = (f * (camera[3] * bx + camera[4] * by + camera[5] * bz) - py * bd) / d;
  const middleU = px + camera[13] - 0.5;
  const middleV = py + camera[14] - 0.5;
  const wideU = 1.5 * (Math.abs(au) + Math.abs(bu));
  const wideV = 1.5 * (Math.abs(av) + Math.abs(bv));
  if (!(middleU - wideU >= 0 && middleV - wideV >= 0 && middleU + wideU < size - 1 && middleV + wideV < size - 1)) return false;
  let mean = 0;
  for (let s = 0; s < SPOTS; s++) {
    const p = (s & 3) - 1.5;
    const q = (s >> 2) - 1.5;
    const u = middleU + p * au + q * bu;
    const v = middleV + p * av + q * bv;
    const left = u | 0;
    const top = v | 0;
    const n = top * size + left;
    const fx = u - left;
    const fy = v - top;
    out[s] = (light[n] * (1 - fx) + light[n + 1] * fx) * (1 - fy) + (light[n + size] * (1 - fx) + light[n + size + 1] * fx) * fy;
    mean += out[s] / SPOTS;
  }
  let spread = SPOTS * FAINT * FAINT;
  for (let s = 0; s < SPOTS; s++) spread += (out[s] - mean) * (out[s] - mean);
  spread = Math.sqrt(spread);
  for (let s = 0; s < SPOTS; s++) out[s] = (out[s] - mean) / spread;
  return true;
}

function setTint(out: Float32Array, i: number, r: number, g: number, b: number): void {
  const sum = r + g + b + DARK;
  out[i] = r / sum;
  out[i + 1] = g / sum;
  out[i + 2] = b / sum;
}

/** What the colours and patterns say is collected here when wanted. */
interface Tints {
  /** Spots that both show, and those with clearly different colours. */
  count: number;
  clashing: number;
  /** Those of them that shine does not explain. */
  certain: number;
  /** Likewise for patterns. */
  unlike: number;
  compared: number;
  /** What "no idea" weighs against the patterns that were compared. */
  few: number;
}

/**
 * The misfit of b's points in a's pictures, one number per point and picture.
 * `r` takes places in b to a. Returns the average. Millions of points pass
 * through here, so it makes no lists and takes none apart (`const [a, b] = …`):
 * in Safari that took longer than the calculation.
 */
function misfits(a: Side, b: Side, r: Motion, whole: Worth, out?: Float32Array, tints?: Tints): number {
  const own = whole.tint || whole.pattern ? ownOf([a, b]) : 0;
  const worth = { tint: whole.tint * own, pattern: whole.pattern * own };
  if (!worth.tint && !worth.pattern && !tints) return misfitsInShape(a, b, r, out);
  const sums: Sums = { total: 0, unlike: 0, compared: 0 };
  const taken = Float64Array.from([...r.R, ...r.t]);
  a.looks.forEach(({ camera, size, edge, depth, agree, tint, light, from }, l) => {
    const { R, t } = chain(camera, r);
    const seenFrom = numbersOf({ ...camera, R, t }, from);
    inLook(size, edge, depth, agree, tint, light, seenFrom, taken, a.reach, b.count, b.at, b.facing, b.tint, b.steps, b.pattern, worth.tint, worth.pattern, sums, out?.subarray(l * b.count) ?? null, tints ?? null);
  });
  const { total, unlike, compared } = sums;
  const k = a.looks.length * b.count;
  const few = k * FEW_PATTERNS;
  if (tints) tints.few += few;
  if (!worth.pattern) return total / k;
  return total / k + (worth.pattern * (unlike + few)) / (compared + few);
}

/** What was found so far. */
interface Sums {
  total: number;
  /** For the patterns: how much is unlike, of how much there is. */
  unlike: number;
  compared: number;
}
const seen = new Float32Array(SPOTS);

/**
 * One picture's part. It takes numbers and lists of numbers only: Safari gives up its fastest form of a function for
 * hundreds of calls when an object comes in that was made elsewhere, as those from another worker are. `camera` holds how it is
 * turned, where, its focal length, its middle, and its place among b's; `taken` how b's places are turned and moved to a's.
 */
function inLook(size: number, edge: Float32Array, depth: Float32Array, agree: Uint8Array, tint: Float32Array, light: Float32Array, camera: Float64Array, taken: Float64Array, reach: number, count: number, at: Float32Array, facing: Float32Array, tintB: Float32Array, steps: Float32Array, pattern: Float32Array, worthTint: number, worthPattern: number, sums: Sums, out: Float32Array | null, tints: Tints | null): void {
  const f = camera[12];
  const cx = camera[13];
  const cy = camera[14];
  let total = sums.total;
  let unlike = sums.unlike;
  let compared = sums.compared;
  for (let i = 0; i < count; i++) {
    const x = at[i * 3];
    const y = at[i * 3 + 1];
    const z = at[i * 3 + 2];
    const d = camera[6] * x + camera[7] * y + camera[8] * z + camera[11];
    let u = (f * (camera[0] * x + camera[1] * y + camera[2] * z + camera[9])) / d + cx;
    let v = (f * (camera[3] * x + camera[4] * y + camera[5] * z + camera[10])) / d + cy;
    let past = 0; // How far beyond the window.
    if (u < 0.5) { past += 0.5 - u; u = 0.5; }
    if (v < 0.5) { past += 0.5 - v; v = 0.5; }
    if (u > size - 1) { past += u - size + 1; u = size - 1; }
    if (v > size - 1) { past += v - size + 1; v = size - 1; }
    const px = Math.min(size - 1.01, u - 0.5);
    const py = Math.min(size - 1.01, v - 0.5);
    const left = px | 0;
    const top = py | 0;
    const q = top * size + left;
    const fx = px - left;
    const fy = py - top;
    const away = (edge[q] * (1 - fx) + edge[q + 1] * fx) * (1 - fy) + (edge[q + size] * (1 - fx) + edge[q + size + 1] * fx) * fy;
    const outside = ((away + past) * d) / f / reach;
    let misfit = 0;
    if (outside > 0) misfit = Math.min(MOST, outside);
    else {
      const j = (v | 0) * size + (u | 0);
      if (depth[j] && agree[j]) {
        const before = (depth[j] - d) / reach;
        if (before > DEPTH_SLACK) misfit = Math.min(MOST, before - DEPTH_SLACK);
        else if (before > -0.06 && faces(facing, i, taken, x, y, z, camera)) {
          let off = 0;
          for (let c = 0; c < 3; c++) {
            const above = tint[q * 3 + c] * (1 - fx) + tint[q * 3 + 3 + c] * fx;
            const below = tint[(q + size) * 3 + c] * (1 - fx) + tint[(q + size) * 3 + 3 + c] * fx;
            off += Math.abs(above * (1 - fy) + below * fy - tintB[i * 3 + c]);
          }
          off = Math.min(MOST_TINT, off);
          misfit = worthTint * off;
          if (tints) {
            tints.count++;
            if (off > CLASH) {
              let paler = off;
              for (let step = 1; step <= 3; step++) {
                const less = 1 - (PALER * step) / 3;
                let [here, there] = [0, 0];
                for (let c = 0; c < 3; c++) {
                  const above = tint[q * 3 + c] * (1 - fx) + tint[q * 3 + 3 + c] * fx;
                  const below = tint[(q + size) * 3 + c] * (1 - fx) + tint[(q + size) * 3 + 3 + c] * fx;
                  const shown = above * (1 - fy) + below * fy;
                  const own = tintB[i * 3 + c];
                  here += Math.abs(GREY + (shown - GREY) * less - own);
                  there += Math.abs(shown - GREY - (own - GREY) * less);
                }
                paler = Math.min(paler, here, there);
              }
              tints.clashing++;
              if (paler > CLASH) tints.certain++;
            }
          }
          if ((worthPattern || tints) && readPattern(light, size, camera, at, steps, i, seen)) {
            // Weighted by how much pattern there is, so plain areas have no say.
            let alike = 0;
            let own = 0;
            let other = 0;
            for (let s = 0; s < SPOTS; s++) {
              const mine = pattern[i * SPOTS + s];
              alike += mine * seen[s];
              own += mine * mine;
              other += seen[s] * seen[s];
            }
            const says = Math.max(own, other);
            compared += says;
            unlike += says - alike;
            if (tints) {
              tints.compared += says;
              tints.unlike += says - alike;
            }
          }
        }
      }
    }
    if (out) out[i] = misfit;
    total += misfit;
  }
  sums.total = total;
  sums.unlike = unlike;
  sums.compared = compared;
}

/** The same when only the shape counts. Most of joining is spent here, and phones run it faster without the rest. */
function misfitsInShape({ looks, reach }: Side, { at, count }: Side, r: Motion, out?: Float32Array): number {
  let total = 0;
  looks.forEach(({ camera, size, edge, depth, agree }, l) => {
    total = inLookByShape(size, edge, depth, agree, numbersOf({ ...camera, ...chain(camera, r) }), reach, count, at, total, out?.subarray(l * count) ?? null);
  });
  return total / (looks.length * count);
}

/** One picture's part of that, added to `total`. Numbers and lists of numbers only, as above. */
function inLookByShape(size: number, edge: Float32Array, depth: Float32Array, agree: Uint8Array, camera: Float64Array, reach: number, count: number, at: Float32Array, total: number, out: Float32Array | null): number {
  const f = camera[12];
  const cx = camera[13];
  const cy = camera[14];
  for (let i = 0; i < count; i++) {
    const x = at[i * 3];
    const y = at[i * 3 + 1];
    const z = at[i * 3 + 2];
    const d = camera[6] * x + camera[7] * y + camera[8] * z + camera[11];
    let u = (f * (camera[0] * x + camera[1] * y + camera[2] * z + camera[9])) / d + cx;
    let v = (f * (camera[3] * x + camera[4] * y + camera[5] * z + camera[10])) / d + cy;
    let past = 0;
    if (u < 0.5) { past += 0.5 - u; u = 0.5; }
    if (v < 0.5) { past += 0.5 - v; v = 0.5; }
    if (u > size - 1) { past += u - size + 1; u = size - 1; }
    if (v > size - 1) { past += v - size + 1; v = size - 1; }
    const px = Math.min(size - 1.01, u - 0.5);
    const py = Math.min(size - 1.01, v - 0.5);
    const left = px | 0;
    const top = py | 0;
    const q = top * size + left;
    const fx = px - left;
    const fy = py - top;
    const away = (edge[q] * (1 - fx) + edge[q + 1] * fx) * (1 - fy) + (edge[q + size] * (1 - fx) + edge[q + size + 1] * fx) * fy;
    const outside = ((away + past) * d) / f / reach;
    let misfit = 0;
    if (outside > 0) misfit = Math.min(MOST, outside);
    else {
      const j = (v | 0) * size + (u | 0);
      if (depth[j] && agree[j]) {
        const before = (depth[j] - d) / reach;
        if (before > DEPTH_SLACK) misfit = Math.min(MOST, before - DEPTH_SLACK);
      }
    }
    if (out) out[i] = misfit;
    total += misfit;
  }
  return total;
}

function faces(facing: Float32Array, i: number, taken: Float64Array, x: number, y: number, z: number, camera: Float64Array): boolean {
  const nx = facing[i * 3];
  const ny = facing[i * 3 + 1];
  const nz = facing[i * 3 + 2];
  const dx = camera[15] - (taken[0] * x + taken[1] * y + taken[2] * z + taken[9]);
  const dy = camera[16] - (taken[3] * x + taken[4] * y + taken[5] * z + taken[10]);
  const dz = camera[17] - (taken[6] * x + taken[7] * y + taken[8] * z + taken[11]);
  const along = (taken[0] * nx + taken[1] * ny + taken[2] * nz) * dx + (taken[3] * nx + taken[4] * ny + taken[5] * nz) * dy + (taken[6] * nx + taken[7] * ny + taken[8] * nz) * dz;
  return along > SQUARE * Math.sqrt(dx * dx + dy * dy + dz * dz);
}

export interface Verdict {
  /** Misfit in shape, in reaches. */
  shape: number;
  /** Share of the spots that both show where the colours are clearly different. */
  clash: number;
  /** The same without those that shine explains. Only this says that something is wrong, but on pale things it cannot tell the right way from others. */
  surelyClash: number;
  /** How unlike the surface's patterns are there: 0 when the same, 1 when unrelated. */
  pattern: number;
  /** How sure the patterns are to belong together, from 0 to 1. Low when few could be compared. */
  alike: number;
  /** Share of the spots, over all pictures, that both show. At 0 the two hide from each other, and nothing was compared. */
  shown: number;
}

export function judge(a: Side, b: Side, r: Motion): Verdict {
  const tints: Tints = { count: 0, clashing: 0, certain: 0, unlike: 0, compared: 0, few: 0 };
  const shape = misfits(a, b, r, SHAPE_ONLY, undefined, tints) + misfits(b, a, undo(r), SHAPE_ONLY, undefined, tints);
  // Colours of the room neither speak for a way nor against it.
  const own = ownOf([a, b]);
  return {
    shape,
    clash: tints.count ? (own * tints.clashing) / tints.count : 0,
    surelyClash: tints.count ? (own * tints.certain) / tints.count : 0,
    pattern: tints.compared ? tints.unlike / tints.compared : 1,
    alike: (own * Math.max(0, tints.compared - tints.unlike)) / (tints.compared + tints.few),
    shown: tints.count / Math.max(1, a.looks.length * b.count + b.looks.length * a.count),
  };
}

/** What a position is moved around. */
export interface Middle {
  centre: Vec3;
  reach: number;
  up: Vec3;
}

/** Ways to move: turns are in radians, slides in reaches. */
type Way = { turns: boolean; axis: Vec3 };
export function waysToMove(up: Vec3): Way[] {
  const [a, b] = levelAxes(up);
  const turns = (axis: Vec3) => ({ turns: true, axis });
  const slides = (axis: Vec3) => ({ turns: false, axis });
  return [turns(up), turns(a), turns(b), slides(a), slides(b), slides(up)];
}

/** Turns about the object's own centre, so that turning does not also move it. */
export function nudge({ R, t }: Motion, { centre, reach }: Pick<Side, 'centre' | 'reach'>, ways: Way[], by: ArrayLike<number>, from = 0): Motion {
  let turned = R;
  let middle = move({ R, t }, centre);
  ways.forEach(({ turns, axis }, i) => {
    const d = by[from + i];
    if (turns) turned = multiply(turnAround(axis, d), turned);
    else middle = add(middle, [axis[0] * d * reach, axis[1] * d * reach, axis[2] * d * reach]);
  });
  return { R: turned, t: subtract(middle, turn(turned, centre)) };
}

/** Improves a rough fit step by step (Levenberg and Marquardt's method). */
export function improve(a: Side, b: Side, start: Motion, rounds: number): { motion: Motion; misfit: number } {
  const ways = waysToMove(a.up);
  const n = ways.length;
  const inA = b.count * a.looks.length;
  const inB = a.count * b.looks.length;
  const evaluate = (m: Motion, out: Float32Array) =>
    misfits(a, b, m, SHAPE_ONLY, out.subarray(0, inA)) + misfits(b, a, undo(m), SHAPE_ONLY, out.subarray(inA));
  const [now, other] = [new Float32Array(inA + inB), new Float32Array(inA + inB)];
  const slopes = ways.map(() => new Float32Array(inA + inB));
  const H = 0.012;
  let motion = start;
  let misfit = evaluate(motion, now);
  let caution = 1e-2;
  for (let round = 0; round < rounds; round++) {
    ways.forEach((_, i) => {
      const by = new Array(n).fill(0);
      by[i] = H;
      evaluate(nudge(motion, b, ways, by), slopes[i]);
      by[i] = -H;
      evaluate(nudge(motion, b, ways, by), other);
      for (let q = 0; q < other.length; q++) slopes[i][q] = (slopes[i][q] - other[q]) / (2 * H);
    });
    const A = new Float64Array(n * n);
    const g = new Float64Array(n);
    for (let q = 0; q < now.length; q++) {
      if (!now[q]) continue;
      const w = 1 / (now[q] + 0.02);
      for (let i = 0; i < n; i++) {
        const s = slopes[i][q];
        if (!s) continue;
        g[i] -= w * s * now[q];
        for (let j = 0; j < n; j++) A[i * n + j] += w * s * slopes[j][q];
      }
    }
    let gained = 0;
    for (let attempt = 0; attempt < 4; attempt++, caution *= 6) {
      const B = A.map((v, i) => (i % (n + 1) === 0 ? v * (1 + caution) + 1 : v));
      const by = solveSystem(B, g.slice()).map((v) => Math.max(-0.3, Math.min(0.3, v)));
      const next = nudge(motion, b, ways, by);
      const result = evaluate(next, other);
      if (!(result < misfit)) continue;
      gained = (misfit - result) / misfit;
      [motion, misfit] = [next, result];
      now.set(other);
      caution = Math.max(1e-4, caution / 4);
      break;
    }
    if (gained < 2e-3) break;
  }
  return { motion, misfit };
}

/** How badly the positions fit each other when they are moved like this. */
export function misfitOf(sides: Side[], motions: Motion[], worth: Worth): number {
  let sum = 0;
  for (let i = 0; i < sides.length; i++) {
    for (let k = i + 1; k < sides.length; k++) {
      const r = chain(undo(motions[i]), motions[k]);
      sum += misfits(sides[i], sides[k], r, worth) + misfits(sides[k], sides[i], undo(r), worth);
    }
  }
  return sum;
}

/** Does all of `settling` by itself. */
export function settleTogether(sides: Side[], start: Motion[], tries: number, spread: number, worth: Worth): Motion[] {
  const steps = settling(sides, start, tries, spread);
  let step = steps.next();
  while (!step.done) step = steps.next(step.value.map((motions) => misfitOf(sides, motions, worth)));
  return step.value;
}

/**
 * Moves all positions but the first at the same time until all fit each other,
 * by trying variations and learning which ones go together (CMA-ES, Hansen
 * 2016). The misfit has many small dips, in which `improve` gets stuck.
 * Gives a few ways at a time, which can be tried side by side, and has to be told the misfit of each.
 */
export function* settling(sides: Pick<Side, 'centre' | 'reach' | 'up'>[], start: Motion[], tries: number, spread: number): Generator<Motion[][], Motion[], number[]> {
  const ways = waysToMove(sides[0].up);
  const n = (sides.length - 1) * ways.length;
  const random = dice(7);
  const bell = () => Math.sqrt(-2 * Math.log(random() + 1e-12)) * Math.cos(2 * Math.PI * random());
  // Half a reach of slide moves the outline about as much as a radian of turn.
  const place = (x: ArrayLike<number>) => {
    const by = Array.from(x, (v, i) => (ways[i % ways.length].turns ? v : v * 0.5));
    return start.map((m, k) => (k ? nudge(m, sides[k], ways, by, (k - 1) * ways.length) : m));
  };

  const batch = 4 + Math.floor(3 * Math.log(n));
  const parents = batch >> 1;
  const raw = Array.from({ length: parents }, (_, i) => Math.log(parents + 0.5) - Math.log(i + 1));
  const rawSum = raw.reduce((s, v) => s + v, 0);
  const share = raw.map((v) => v / rawSum);
  const voices = 1 / share.reduce((s, v) => s + v * v, 0);
  const cs = (voices + 2) / (n + voices + 5);
  const damping = 1 + cs + 2 * Math.max(0, Math.sqrt((voices - 1) / (n + 1)) - 1);
  const cc = (4 + voices / n) / (n + 4 + (2 * voices) / n);
  const c1 = 2 / ((n + 1.3) ** 2 + voices);
  const cm = Math.min(1 - c1, (2 * (voices - 2 + 1 / voices)) / ((n + 2) ** 2 + voices));
  const usual = Math.sqrt(n) * (1 - 1 / (4 * n) + 1 / (21 * n * n));

  const middle = new Float64Array(n);
  const pathC = new Float64Array(n);
  const pathS = new Float64Array(n);
  const C = Array.from({ length: n }, (_, i) => Float64Array.from({ length: n }, (_, j) => +(i === j)));
  let sigma = spread;
  let best = { x: Array.from(middle), misfit: (yield [place(middle)])[0] };
  for (let used = 1; used < tries && sigma > 6e-4; used += batch) {
    const L = C.map((row) => row.slice()); // Cholesky: L times its transpose is C.
    for (let i = 0; i < n; i++) {
      for (let j = 0; j <= i; j++) {
        let s = C[i][j];
        for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k];
        L[i][j] = i === j ? Math.sqrt(Math.max(1e-12, s)) : s / L[j][j];
      }
    }
    const drawn = Array.from({ length: batch }, () => {
      const z = Array.from({ length: n }, bell);
      const y = z.map((_, i) => { let s = 0; for (let k = 0; k <= i; k++) s += L[i][k] * z[k]; return s; });
      const x = y.map((v, i) => middle[i] + sigma * v);
      return { z, y, x };
    });
    const found = yield drawn.map(({ x }) => place(x));
    const tried = drawn.map((one, i) => ({ ...one, misfit: found[i] })).sort((a, b) => a.misfit - b.misfit);
    if (tried[0].misfit < best.misfit) best = tried[0];
    const mix = (pick: 'y' | 'z', k: number) => share.reduce((s, w, i) => s + w * tried[i][pick][k], 0);
    for (let k = 0; k < n; k++) {
      middle[k] += sigma * mix('y', k);
      pathS[k] = (1 - cs) * pathS[k] + Math.sqrt(cs * (2 - cs) * voices) * mix('z', k);
    }
    const travelled = Math.hypot(...pathS);
    const steady = travelled / usual < 1.4 + 2 / (n + 1) ? 1 : 0;
    for (let k = 0; k < n; k++) pathC[k] = (1 - cc) * pathC[k] + steady * Math.sqrt(cc * (2 - cc) * voices) * mix('y', k);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const s = share.reduce((sum, w, k) => sum + w * tried[k].y[i] * tried[k].y[j], 0);
        C[i][j] = (1 - c1 - cm) * C[i][j] + c1 * pathC[i] * pathC[j] + cm * s;
      }
    }
    sigma *= Math.exp((cs / damping) * (travelled / usual - 1));
  }
  return place(best.x);
}

/** `count` numbers spread evenly over 0 to `length`, or all of them. */
export function spread(length: number, count: number): number[] {
  const n = Math.min(length, count);
  return Array.from({ length: n }, (_, i) => Math.floor(((i + 0.5) * length) / n));
}
