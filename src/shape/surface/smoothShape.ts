// The smoothest shape that goes through what is certain about an object: its print, and the lines along which its
// outlines touch it. On a plain, shiny side the measured depths are wrong, and wrong alike in every picture, so more
// of them do not help there. This shape is what is known instead. `surface.ts` lets it vote where there is no print.
//
// It is found as a distance from the surface that bends as little as possible, after "Smooth Signed Distance
// Surface Reconstruction" (Calakli and Taubin, 2011).

import type { DepthMap } from './depth';
import type { Grid } from '../grid';
import { positionOf } from '../vec';

export interface SmoothShape {
  /** For every cube of the grid, how many cubes it is from the surface. Below 0 is inside. */
  distance: Float32Array;
  /** For every cube, how much print there is on the surface around it, from 0 to 1. Where there is much, depths can be trusted. */
  print: Float32Array;
}

/** The shape is looked for in cubes twice as large as those of the grid, unless that is coarse itself. */
const FINE = 96;
/** Contrast from which a pixel may show print, and from which another picture confirms it. */
const PRINT = 0.5;
const CONFIRMS = 0.6;
/** As in `surface.ts`: how clear a depth must be, and how many neighbours must agree with it. */
const CLEAR = 0.12;
const AGREE = 2;
/** Pixels to each side from which the facing is taken. */
const BESIDE = 2;
/** Print seen flatter than this, as a cosine, says little about where it is. */
const FACES = 0.3;
const FACES_WELL = 0.35;
/**
 * Print shows in every picture that faces it. A highlight wanders over the surface, and is gone in most. So marks
 * count from this share of the pictures on, and fully with all of them.
 */
const SHOWN = 0.8;
/** Marks in a cube after which it certainly has print, and how many cubes around that says something about. */
const CERTAIN = 2;
const AROUND = 2;
/** Pixels from the outline between which it is followed, and how evenly the distance to it must grow there: 4 is a straight edge. */
const OUTSIDE = -0.2;
const INSIDE = -1.2;
const STRAIGHT = 2.4;
/** A line of sight along the outline touches the object somewhere. It says where if the other outlines leave no more than so many cubes of it. */
const LONGEST = 10;
/** Lines of sight are looked at in steps of so many cubes. */
const STRIDE = 0.7;
/** Marks weigh less than this are left out, and from this on they count fully. */
const LEAST = 1.5;
const ENOUGH = 6;
/**
 * In a cube on a sharp edge the marks face two ways, and halfway between is wrong for both: flat sides bulged. So
 * the facing counts only where the marks agree: 1 is all alike, a square edge gives 0.9.
 */
const EDGE = 0.9;
const ALIKE = 0.98;
/** What it costs to bend, where passing a mark by one cube, or facing another way there, costs 1. */
const BEND = 0.005;
/** What it costs to be inside where the outlines rule the object out, and how far outside it should be there. */
const WALL = 0.3;
const BEYOND = 0.5;
/** Cubes around what the outlines allow that are looked at. Beyond them there is nothing to find. */
const MARGIN = 2;
/** The shape is found roughly first, then finer. Each time so many steps, and again with the outlines that it crossed. */
const LEVELS = 3;
const STEPS = 60;
const ROUNDS = 3;

/** What lies in each cube, added up: how much, where, and which way it faces. */
interface Marks {
  weight: Float64Array;
  at: Float64Array;
  facing: Float64Array;
}
const noMarks = (side: number): Marks => ({ weight: new Float64Array(side ** 3), at: new Float64Array(3 * side ** 3), facing: new Float64Array(3 * side ** 3) });

/** `contrast` and `edges` belong to the pictures of `maps`: how much there is to see at a pixel, and how far it is from the outline. */
export function smoothShape(maps: DepthMap[], contrast: Float32Array[], edges: Float32Array[], grid: Grid): SmoothShape {
  const { side } = grid;
  const coarse = side >= FINE ? side / 2 : side;
  const marks = noMarks(coarse);
  const printed = noMarks(coarse);
  maps.forEach((map, i) => {
    markPrint(map, contrast[i], grid, coarse, printed);
    markOutline(map, edges[i], grid, coarse, marks);
  });
  const print = confirm(printed, maps, contrast, grid, coarse, marks);

  let shape: Float64Array | null = null;
  for (let level = LEVELS - 1; level >= 0; level--) shape = bendLeast(marks, coarse, coarse >> level, shape, grid);

  // How much of the surface around a cube has print.
  const surface = new Float32Array(coarse ** 3);
  for (let i = 0; i < surface.length; i++) surface[i] = Math.abs(shape![i]) < 0.6 || print[i] > 0 ? 1 : 0;
  spread(print, coarse, AROUND);
  spread(surface, coarse, AROUND);
  for (let i = 0; i < print.length; i++) print[i] = Math.min(1, print[i] / (surface[i] + 0.01));

  const distance = resized(shape!, coarse, side);
  const by = side / coarse;
  for (let i = 0; i < distance.length; i++) distance[i] *= by;
  return { distance, print: resized(print, coarse, side) };
}

/** Adds something seen at x, y, z, in cubes of the grid. */
function add({ weight, at, facing }: Marks, coarse: number, by: number, x: number, y: number, z: number, nx: number, ny: number, nz: number, worth: number): void {
  const a = x / by;
  const b = y / by;
  const c = z / by;
  if (!(a >= 1 && b >= 1 && c >= 1 && a < coarse - 1 && b < coarse - 1 && c < coarse - 1)) return;
  const i = ((c | 0) * coarse + (b | 0)) * coarse + (a | 0);
  weight[i] += worth;
  at[i * 3] += worth * a;
  at[i * 3 + 1] += worth * b;
  at[i * 3 + 2] += worth * c;
  facing[i * 3] += worth * nx;
  facing[i * 3 + 1] += worth * ny;
  facing[i * 3 + 2] += worth * nz;
}

/** Print and edges, where the depth is clear. */
function markPrint({ view: { camera, size }, depth, clear, agree }: DepthMap, contrast: Float32Array, { origin, cell, side }: Grid, coarse: number, marks: Marks): void {
  const { R, f, cx, cy } = camera;
  const from = positionOf(camera).map((v, k) => (v - origin[k]) / cell);
  const place = (q: number, to: Float64Array) => {
    const d = depth[q] / cell;
    const a = (((q % size) + 0.5 - cx) / f) * d;
    const b = ((((q / size) | 0) + 0.5 - cy) / f) * d;
    for (let k = 0; k < 3; k++) to[k] = from[k] + R[k] * a + R[3 + k] * b + R[6 + k] * d;
  };
  const good = (q: number) => depth[q] > 0 && contrast[q] >= PRINT && clear[q] > CLEAR && agree[q] >= AGREE;
  const at = new Float64Array(3);
  const left = new Float64Array(3);
  const right = new Float64Array(3);
  const above = new Float64Array(3);
  const below = new Float64Array(3);
  for (let y = BESIDE; y < size - BESIDE; y++) {
    for (let x = BESIDE; x < size - BESIDE; x++) {
      const q = y * size + x;
      if (!good(q) || !good(q - BESIDE) || !good(q + BESIDE) || !good(q - BESIDE * size) || !good(q + BESIDE * size)) continue;
      place(q, at);
      place(q - BESIDE, left);
      place(q + BESIDE, right);
      place(q - BESIDE * size, above);
      place(q + BESIDE * size, below);
      const ux = right[0] - left[0];
      const uy = right[1] - left[1];
      const uz = right[2] - left[2];
      const vx = below[0] - above[0];
      const vy = below[1] - above[1];
      const vz = below[2] - above[2];
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;
      const tx = from[0] - at[0];
      const ty = from[1] - at[1];
      const tz = from[2] - at[2];
      const long = Math.hypot(nx, ny, nz);
      const cos = (nx * tx + ny * ty + nz * tz) / (long * Math.hypot(tx, ty, tz));
      if (!(Math.abs(cos) > FACES)) continue;
      const s = Math.sign(cos) / long; // It faces the camera.
      add(marks, coarse, side / coarse, at[0], at[1], at[2], nx * s, ny * s, nz * s, Math.abs(cos) * contrast[q]);
    }
  }
}

/** Where the outline touches the object: on its line of sight, in the middle of what the other outlines leave of that. */
function markOutline({ view: { camera, size } }: DepthMap, edge: Float32Array, { origin, cell, side, allowed }: Grid, coarse: number, marks: Marks): void {
  const { R, f, cx, cy } = camera;
  const from = positionOf(camera).map((v, k) => (v - origin[k]) / cell);
  const away = Math.hypot(from[0] - side / 2, from[1] - side / 2, from[2] - side / 2);
  for (let y = 2; y < size - 2; y++) {
    for (let x = 2; x < size - 2; x++) {
      const q = y * size + x;
      const e = edge[q];
      if (e <= INSIDE || e > OUTSIDE) continue;
      const gx = edge[q + 2] - edge[q - 2];
      const gy = edge[q + 2 * size] - edge[q - 2 * size];
      const g = Math.hypot(gx, gy);
      if (g < STRAIGHT) continue;
      // The line right on the outline, and one a pixel and a half further in, which passes through the object.
      const a = (x + 0.5 - (e * gx) / g - cx) / f;
      const b = (y + 0.5 - (e * gy) / g - cy) / f;
      const l = Math.hypot(a, b, 1);
      const wx = (R[0] * a + R[3] * b + R[6]) / l;
      const wy = (R[1] * a + R[4] * b + R[7]) / l;
      const wz = (R[2] * a + R[5] * b + R[8]) / l;
      const ia = (x + 0.5 - ((e + 1.5) * gx) / g - cx) / f;
      const ib = (y + 0.5 - ((e + 1.5) * gy) / g - cy) / f;
      const il = Math.hypot(ia, ib, 1);
      const jx = (R[0] * ia + R[3] * ib + R[6]) / il;
      const jy = (R[1] * ia + R[4] * ib + R[7]) / il;
      const jz = (R[2] * ia + R[5] * ib + R[8]) / il;
      let first = -1;
      let last = -1;
      for (let t = Math.max(0, away - side); t < away + side; t += STRIDE) {
        const X = from[0] + jx * t;
        const Y = from[1] + jy * t;
        const Z = from[2] + jz * t;
        if (!(X >= 0 && Y >= 0 && Z >= 0 && X < side && Y < side && Z < side)) continue;
        if (!allowed[((Z | 0) * side + (Y | 0)) * side + (X | 0)]) continue;
        if (first < 0) first = t;
        last = t;
      }
      if (first < 0 || last - first > LONGEST) continue;
      const t = (first + last) / 2;
      // It faces the way the outline does, straight away from the line.
      let nx = R[0] * gx + R[3] * gy;
      let ny = R[1] * gx + R[4] * gy;
      let nz = R[2] * gx + R[5] * gy;
      const along = nx * wx + ny * wy + nz * wz;
      nx -= along * wx;
      ny -= along * wy;
      nz -= along * wz;
      const n = Math.hypot(nx, ny, nz);
      add(marks, coarse, side / coarse, from[0] + wx * t, from[1] + wy * t, from[2] + wz * t, nx / n, ny / n, nz / n, (1 - (last - first) / (LONGEST + 2)) ** 2);
    }
  }
}

/** Adds those marks of `printed` to `marks` that show in the other pictures too. Returns how certain it is that a cube has print. */
function confirm(printed: Marks, maps: DepthMap[], contrast: Float32Array[], { origin, cell, side }: Grid, coarse: number, marks: Marks): Float32Array {
  const certain = new Float32Array(coarse ** 3);
  const froms = maps.map((m) => positionOf(m.view.camera));
  const wide = (side / coarse) * cell;
  for (let i = 0; i < certain.length; i++) {
    const w = printed.weight[i];
    if (!w) continue;
    const x = origin[0] + (printed.at[i * 3] / w) * wide;
    const y = origin[1] + (printed.at[i * 3 + 1] / w) * wide;
    const z = origin[2] + (printed.at[i * 3 + 2] / w) * wide;
    const nx = printed.facing[i * 3];
    const ny = printed.facing[i * 3 + 1];
    const nz = printed.facing[i * 3 + 2];
    const long = Math.hypot(nx, ny, nz) || 1;
    let shown = 0;
    let faced = 0;
    for (let j = 0; j < maps.length; j++) {
      const { view: { camera: { R, t, f, cx, cy }, size }, depth } = maps[j];
      const vx = froms[j][0] - x;
      const vy = froms[j][1] - y;
      const vz = froms[j][2] - z;
      const cos = (nx * vx + ny * vy + nz * vz) / (long * Math.hypot(vx, vy, vz));
      if (cos < FACES_WELL) continue;
      const d = R[6] * x + R[7] * y + R[8] * z + t[2];
      const u = Math.floor((f * (R[0] * x + R[1] * y + R[2] * z + t[0])) / d + cx);
      const v = Math.floor((f * (R[3] * x + R[4] * y + R[5] * z + t[1])) / d + cy);
      if (!(u >= 1 && v >= 1 && u < size - 1 && v < size - 1)) continue;
      const q = v * size + u;
      if (!depth[q] || depth[q] < d - 4 * cell) continue; // Something else is in front of it.
      let best = 0;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) best = Math.max(best, contrast[j][q + b * size + a]);
      faced += cos;
      if (best >= CONFIRMS) shown += cos;
    }
    const share = faced ? Math.max(0, (shown / faced - SHOWN) / (1 - SHOWN)) : 0;
    const keep = share * share * (3 - 2 * share);
    if (!keep) continue;
    certain[i] = Math.min(1, (w * keep) / CERTAIN);
    marks.weight[i] += w * keep;
    for (let k = i * 3; k < i * 3 + 3; k++) {
      marks.at[k] += printed.at[k] * keep;
      marks.facing[k] += printed.facing[k] * keep;
    }
  }
  return certain;
}

/**
 * The distance, in cubes of this size, that passes through the marks, grows the way they face, and bends as little as
 * possible. `rough` is the same with half as many cubes a side.
 */
function bendLeast(all: Marks, coarse: number, side: number, rough: Float64Array | null, grid: Grid): Float64Array {
  const cubes = side ** 3;
  const layer = side * side;
  const corners = [0, 1, side, side + 1, layer, layer + 1, layer + side, layer + side + 1];
  const { count, cube, shares, worth, faceWorth, facing } = gather(all, coarse, side, corners);

  // Only in and around what the outlines allow. That leaves out most of the space.
  const empty = ruledOut(grid, side);
  const around = Float32Array.from(empty, (v) => 1 - v);
  spread(around, side, MARGIN);
  const looked = Uint8Array.from(around, (v) => (v > 1e-4 ? 1 : 0));
  for (let m = 0; m < count; m++) for (const c of corners) looked[cube[m] + c] = 1;
  const bends = bendsIn(looked, side);
  const inside = Int32Array.from(looked.keys()).filter((i) => looked[i]);

  const x = rough ? Float64Array.from(resized(rough, side / 2, side), (v) => v * 2) : Float64Array.from(empty, (v) => (v ? 1 : -1));
  const wall = new Float32Array(cubes);
  /** What all the costs together say about `v`: how each cube would like to change. */
  const pull = (v: Float64Array, to: Float64Array) => {
    to.fill(0);
    for (const { from, s, t } of bends) {
      if (t) {
        // How much the slope along one direction changes along the other.
        for (let j = 0; j < from.length; j++) {
          const i = from[j];
          const d = 2 * BEND * (v[i + s + t] - v[i + s] - v[i + t] + v[i]);
          to[i + s + t] += d;
          to[i + s] -= d;
          to[i + t] -= d;
          to[i] += d;
        }
      } else {
        for (let j = 0; j < from.length; j++) {
          const i = from[j];
          const d = BEND * (v[i - s] - 2 * v[i] + v[i + s]);
          to[i - s] += d;
          to[i] -= 2 * d;
          to[i + s] += d;
        }
      }
    }
    for (let j = 0; j < inside.length; j++) to[inside[j]] += wall[inside[j]] * v[inside[j]];
    for (let m = 0; m < count; m++) {
      const i = cube[m];
      let here = 0;
      for (let c = 0; c < 8; c++) here += shares[m * 8 + c] * v[i + corners[c]];
      here *= worth[m];
      for (let c = 0; c < 8; c++) to[i + corners[c]] += shares[m * 8 + c] * here;
      for (let bit = 1; bit < 8; bit *= 2) {
        let slope = 0;
        for (let c = 0; c < 8; c++) slope += c & bit ? v[i + corners[c]] : -v[i + corners[c]];
        slope *= faceWorth[m] / 16;
        for (let c = 0; c < 8; c++) to[i + corners[c]] += c & bit ? slope : -slope;
      }
    }
  };

  const wanted = new Float64Array(cubes);
  const left = new Float64Array(cubes);
  const way = new Float64Array(cubes);
  const answer = new Float64Array(cubes);
  for (let round = 0; round < ROUNDS; round++) {
    wanted.fill(0);
    for (let m = 0; m < count; m++) {
      for (let k = 0; k < 3; k++) {
        const slope = (faceWorth[m] * facing[m * 3 + k]) / 4;
        for (let c = 0; c < 8; c++) wanted[cube[m] + corners[c]] += c & (1 << k) ? slope : -slope;
      }
    }
    if (round) {
      for (const i of inside) {
        if (empty[i] && x[i] < BEYOND) wall[i] = WALL;
        wanted[i] += wall[i] * BEYOND;
      }
    }
    // Conjugate gradients: each step goes where the costs fall, but never undoes an earlier one.
    pull(x, answer);
    let rest = 0;
    for (const i of inside) {
      left[i] = way[i] = wanted[i] - answer[i];
      rest += left[i] * left[i];
    }
    for (let step = 0; step < STEPS && rest > 1e-9; step++) {
      pull(way, answer);
      let steep = 0;
      for (let j = 0; j < inside.length; j++) steep += way[inside[j]] * answer[inside[j]];
      const far = rest / steep;
      let next = 0;
      for (let j = 0; j < inside.length; j++) {
        const i = inside[j];
        x[i] += far * way[i];
        left[i] -= far * answer[i];
        next += left[i] * left[i];
      }
      const keep = next / rest;
      for (let j = 0; j < inside.length; j++) way[inside[j]] = left[inside[j]] + keep * way[inside[j]];
      rest = next;
    }
  }
  for (let i = 0; i < cubes; i++) if (!looked[i]) x[i] = Math.max(1, x[i]);
  return x;
}

/** The marks in cubes of this size: the first of the eight cube centres around each, what share each of those has in it, and which way it faces. */
function gather(all: Marks, coarse: number, side: number, corners: number[]) {
  const by = coarse / side;
  const { weight, at, facing } = by === 1 ? all : noMarks(side);
  if (by > 1) {
    for (let c = 0, i = 0; c < coarse; c++) {
      for (let b = 0; b < coarse; b++) {
        for (let a = 0; a < coarse; a++, i++) {
          if (!all.weight[i]) continue;
          const j = (Math.floor(c / by) * side + Math.floor(b / by)) * side + Math.floor(a / by);
          weight[j] += all.weight[i];
          for (let k = 0; k < 3; k++) {
            at[j * 3 + k] += all.at[i * 3 + k] / by;
            facing[j * 3 + k] += all.facing[i * 3 + k];
          }
        }
      }
    }
  }
  const used: number[] = [];
  for (let i = 0; i < weight.length; i++) if (weight[i] > LEAST) used.push(i);
  const cube = new Int32Array(used.length);
  const shares = new Float64Array(used.length * corners.length);
  const worth = new Float64Array(used.length);
  const faceWorth = new Float64Array(used.length);
  const faces = new Float64Array(used.length * 3);
  used.forEach((i, m) => {
    const low = [0, 0, 0];
    const past = [0, 0, 0];
    const long = Math.hypot(facing[i * 3], facing[i * 3 + 1], facing[i * 3 + 2]);
    for (let k = 0; k < 3; k++) {
      const p = at[i * 3 + k] / weight[i] - 0.5;
      low[k] = Math.max(0, Math.min(side - 2, Math.floor(p)));
      past[k] = p - low[k];
      faces[m * 3 + k] = facing[i * 3 + k] / (long || 1);
    }
    cube[m] = (low[2] * side + low[1]) * side + low[0];
    corners.forEach((_, c) => {
      shares[m * 8 + c] = (c & 1 ? past[0] : 1 - past[0]) * (c & 2 ? past[1] : 1 - past[1]) * (c & 4 ? past[2] : 1 - past[2]);
    });
    // Marks that face every way say little.
    const alike = long / weight[i];
    worth[m] = Math.min(1, weight[i] / ENOUGH) * alike;
    faceWorth[m] = worth[m] * Math.max(0, Math.min(1, (alike - EDGE) / (ALIKE - EDGE)));
  });
  return { count: used.length, cube, shares, worth, faceWorth, facing: faces };
}

/** 1 for every cube of this size in which the outlines leave no room. */
function ruledOut({ side: fine, allowed }: Grid, side: number): Float32Array {
  const out = new Float32Array(side ** 3).fill(1);
  const by = fine / side;
  for (let c = 0, i = 0; c < fine; c++) {
    for (let b = 0; b < fine; b++) {
      const row = (Math.floor(c / by) * side + Math.floor(b / by)) * side;
      for (let a = 0; a < fine; a++, i++) if (allowed[i]) out[row + Math.floor(a / by)] = 0;
    }
  }
  return out;
}

/** Everywhere that a shape can bend: along a line of three cubes, or, with `t`, across a square of four. */
function bendsIn(looked: Uint8Array, side: number): { from: Int32Array; s: number; t: number }[] {
  const strides = [1, side, side * side];
  const room = (i: number, k: number) => Math.floor(i / strides[k]) % side;
  const all: { from: Int32Array; s: number; t: number }[] = [];
  for (let k = 0; k < 3; k++) {
    const s = strides[k];
    const lines: number[] = [];
    for (let i = 0; i < looked.length; i++) if (looked[i] && room(i, k) > 0 && room(i, k) < side - 1 && looked[i - s] && looked[i + s]) lines.push(i);
    all.push({ from: Int32Array.from(lines), s, t: 0 });
    for (let l = k + 1; l < 3; l++) {
      const t = strides[l];
      const squares: number[] = [];
      for (let i = 0; i < looked.length; i++) if (looked[i] && room(i, k) < side - 1 && room(i, l) < side - 1 && looked[i + s] && looked[i + t] && looked[i + s + t]) squares.push(i);
      all.push({ from: Int32Array.from(squares), s, t });
    }
  }
  return all;
}

/** The same values for a grid with another number of cubes a side. */
function resized(values: ArrayLike<number>, from: number, to: number): Float32Array {
  const out = new Float32Array(to ** 3);
  const low = new Int32Array(to);
  const past = new Float32Array(to);
  for (let i = 0; i < to; i++) {
    const at = Math.max(0, Math.min(from - 1.001, ((i + 0.5) * from) / to - 0.5));
    low[i] = Math.floor(at);
    past[i] = at - low[i];
  }
  const layer = from * from;
  for (let c = 0, i = 0; c < to; c++) {
    const z = past[c];
    for (let b = 0; b < to; b++) {
      const y = past[b];
      const row = (low[c] * from + low[b]) * from;
      for (let a = 0; a < to; a++, i++) {
        const x = past[a];
        const j = row + low[a];
        const near = (values[j] * (1 - x) + values[j + 1] * x) * (1 - y) + (values[j + from] * (1 - x) + values[j + from + 1] * x) * y;
        const far = (values[j + layer] * (1 - x) + values[j + layer + 1] * x) * (1 - y) + (values[j + layer + from] * (1 - x) + values[j + layer + from + 1] * x) * y;
        out[i] = near * (1 - z) + far * z;
      }
    }
  }
  return out;
}

/** Spreads every value over so many cubes to each side, twice. */
function spread(values: Float32Array, side: number, reach: number): void {
  const line = new Float32Array(side);
  for (let k = 0; k < 3; k++) {
    const stride = side ** k;
    for (let start = 0; start < values.length; start++) {
      if (Math.floor(start / stride) % side) continue;
      for (let time = 0; time < 2; time++) {
        for (let i = 0; i < side; i++) line[i] = values[start + i * stride];
        let sum = 0;
        for (let i = 0; i < reach; i++) sum += line[i];
        for (let i = 0; i < side; i++) {
          if (i + reach < side) sum += line[i + reach];
          values[start + i * stride] = sum / (2 * reach + 1);
          if (i >= reach) sum -= line[i - reach];
        }
      }
    }
  }
}
