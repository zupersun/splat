// Puts small splats where there is something to see, such as print and edges, and larger
// ones on plain parts and where nobody sees them. With the same everywhere, print this sharp took four times as many.

import type { Paint } from './paint';
import { pointsOn, type Points, type Solid } from '../surface/surface';

/** So much finer, along each side, the detailed parts are, and so many splats lie along a cube of the grid where it is plain. */
const TIMES = 2;
const PLAIN = 2;
/** Colours that differ by this much from the mean of those right around them, from 0 to 1, are print, which large splats would blur. A gentle change is not: they show it as well. */
const PRINT = 0.003;
/** Right around a point, in steps between the points. */
const AROUND = 1.6;
/** On something dark the same print differs by less, but is seen as well. So a difference counts for more there, by up to 6 times on black, and as it is on a middle grey. */
const GREY = 0.5;
const BLACK = 0.1;
/** How many ways its points face: 0 on a flat part, 0.15 over a right angle. */
const BENT = 0.02;
const FLAT = 0.004;
/** About the most splats an object gets, with those under its surface. When small ones run out, the parts that lose least by it go without. */
const MOST = 500_000;

/** Points that lie apart as far as their size says, in steps of the ones there were. */
export interface Layer {
  points: Points;
  colour: Float32Array;
  size: Float32Array;
}

/** `paintMore` colours points the way the others were, and is told where all of the upper layer will be. `finer` is how these were made. */
export function refine(solid: Solid, points: Points, paint: Paint, finer: number, paintMore: (points: Points, top: Points) => Paint, most = MOST): { top: Layer; under: Layer } {
  const { side } = solid.grid;
  const cubes = cubesOf(solid, points, paint, finer);
  const { count, name, start, print, bent, filmed, numberOf } = cubes;
  const plain = new Set<number>();
  const bends = new Set<number>();
  const detailed: { cube: number; print: number; points: number }[] = [];
  for (let c = 0; c < count; c++) {
    if (bent[c] >= BENT) bends.add(name[c]);
    if (print[c] < PRINT && bent[c] < FLAT) plain.add(name[c]);
    else if (filmed[c] && (print[c] >= PRINT || bent[c] >= BENT)) detailed.push({ cube: name[c], print: print[c], points: start[c + 1] - start[c] });
  }
  // Next to an edge a large one would stick out over it.
  const around = [-1, 0, 1].flatMap((x) => [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((z) => (z * side + y) * side + x)));
  const flat = new Set<number>();
  for (let c = 0; c < count; c++) if (bent[c] < FLAT && !around.some((step) => bends.has(name[c] + step))) flat.add(name[c]);
  for (const cube of [...plain]) if (!flat.has(cube)) plain.delete(cube);
  const wide = pointsOn(solid, PLAIN, plain);
  const large = { points: wide, colour: coloursNear(points, paint, cubes, wide), size: finer / PLAIN };
  const before = { points, colour: paint.colour, size: 1 };
  // Nobody sees what lies under the surface, only that nothing shines through. So it needs no small ones for print.
  const wideBelow = pointsOn(solid, PLAIN, flat);
  const below: number[] = [];
  for (let i = 0; i < points.count; i++) if (!flat.has(name[numberOf[i]])) below.push(i);
  const under = together([{ ...before, only: below }, { points: wideBelow, colour: coloursNear(points, paint, cubes, wideBelow), size: finer / PLAIN }]);
  const chosen = new Set<number>();
  let room = most - under.points.count - wide.count;
  for (let c = 0; c < count; c++) if (!plain.has(name[c])) room -= start[c + 1] - start[c];
  for (const { cube, points } of detailed.sort((a, b) => b.print - a.print)) {
    room -= points * (TIMES * TIMES - 1);
    if (room < 0) break;
    chosen.add(cube);
  }
  const fine = pointsOn(solid, finer * TIMES, chosen);
  const beside: number[] = [];
  for (let i = 0; i < points.count; i++) {
    const cube = name[numberOf[i]];
    if (!plain.has(cube) && !chosen.has(cube)) beside.push(i);
  }
  // The colours of the small ones come last and are put in then.
  const small = { points: fine, colour: new Float32Array(fine.count * 3), size: 1 / TIMES };
  const top = together([{ ...before, only: beside }, large, small]);
  const more = paintMore(fine, top.points);
  // What no picture shows was filled in from around it, which has to do.
  top.colour.set(coloursNear(points, paint, cubes, fine, more), (top.points.count - fine.count) * 3);
  return { top, under };
}

/** The cubes of the grid that the surface passes through, and what each looks like. */
interface Cubes {
  count: number;
  /** Where in the grid each is. */
  name: Int32Array;
  /** The cube of every point, and the points of every cube: in `order` from `start[c]` to `start[c + 1]`. */
  numberOf: Int32Array;
  order: Int32Array;
  start: Int32Array;
  /** How far its colours are from the mean of those right around them. */
  print: Float32Array;
  bent: Float32Array;
  filmed: Uint8Array;
  /** The number of the cube at a place in the grid, or -1. */
  find(points: Points, i: number): number;
}

function cubesOf({ grid: { side, cell, origin } }: Solid, points: Points, { colour, filmed }: Paint, finer: number): Cubes {
  const { count: n, at, facing } = points;
  const numbers = new Int32Array(side ** 3).fill(-1);
  const place = (x: number, y: number, z: number) => (Math.floor((z - origin[2]) / cell - 0.5) * side + Math.floor((y - origin[1]) / cell - 0.5)) * side + Math.floor((x - origin[0]) / cell - 0.5);
  const names: number[] = [];
  const numberOf = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const q = place(at[i * 3], at[i * 3 + 1], at[i * 3 + 2]);
    if (numbers[q] < 0) numbers[q] = names.push(q) - 1;
    numberOf[i] = numbers[q];
  }
  const count = names.length;
  const start = new Int32Array(count + 1);
  for (let i = 0; i < n; i++) start[numberOf[i] + 1]++;
  for (let c = 0; c < count; c++) start[c + 1] += start[c];
  const order = new Int32Array(n);
  const next = start.slice();
  const sums = new Float32Array(count * 3);
  const light = new Float32Array(count);
  const all = new Uint8Array(count).fill(1);
  const step = cell / finer;
  for (let i = 0; i < n; i++) {
    const c = numberOf[i];
    order[next[c]++] = i;
    if (!filmed[i]) all[c] = 0;
    for (let k = 0; k < 3; k++) sums[c * 3 + k] += facing[i * 3 + k];
    light[c] += colour[i * 3] + colour[i * 3 + 1] + colour[i * 3 + 2];
  }
  const reach = AROUND * step;
  const close: number[] = [];
  /** How far a colour is from the mean of those right around it, squared. They may be in the next cubes, or a border between two cubes would show in neither. */
  const fromAround = (i: number): number => {
    const [x, y, z] = [at[i * 3], at[i * 3 + 1], at[i * 3 + 2]];
    close.length = 0;
    for (let corner = 0; corner < 8; corner++) {
      const c = numbers[place(x + (corner & 1 ? reach : -reach), y + (corner & 2 ? reach : -reach), z + (corner & 4 ? reach : -reach))] ?? -1;
      if (c >= 0 && !close.includes(c)) close.push(c);
    }
    let [r, g, b, many] = [0, 0, 0, 0];
    for (const c of close) {
      for (let n = start[c]; n < start[c + 1]; n++) {
        const j = order[n] * 3;
        if (j === i * 3 || (at[j] - x) ** 2 + (at[j + 1] - y) ** 2 + (at[j + 2] - z) ** 2 > reach * reach) continue;
        r += colour[j];
        g += colour[j + 1];
        b += colour[j + 2];
        many++;
      }
    }
    return many ? (colour[i * 3] - r / many) ** 2 + (colour[i * 3 + 1] - g / many) ** 2 + (colour[i * 3 + 2] - b / many) ** 2 : 0;
  };
  const print = new Float32Array(count);
  const bent = new Float32Array(count);
  for (let c = 0; c < count; c++) {
    let apart = 0;
    for (let n = start[c]; n < start[c + 1]; n++) apart += fromAround(order[n]);
    const many = start[c + 1] - start[c];
    print[c] = (Math.sqrt(apart / many) * (BLACK + GREY)) / (BLACK + light[c] / (3 * many));
    bent[c] = 1 - Math.hypot(sums[c * 3], sums[c * 3 + 1], sums[c * 3 + 2]) / (start[c + 1] - start[c]);
  }
  return { count, name: Int32Array.from(names), numberOf, order, start, print, bent, filmed: all, find: ({ at }, i) => numbers[place(at[i * 3], at[i * 3 + 1], at[i * 3 + 2])] };
}

/** Colours for other points in the same cubes: the mean there, leaning on the closest. Those that `known` has are taken from it. */
function coloursNear({ at }: Points, { colour }: Paint, { order, start, find }: Cubes, others: Points, known?: Paint): Float32Array {
  const out = known ? known.colour.slice() : new Float32Array(others.count * 3);
  let c = 0;
  for (let i = 0; i < others.count; i++) {
    // Right at the edge of a cube it may count as being in the next one, which may be empty. Points come cube by cube, so the last one will do.
    const own = find(others, i);
    if (own >= 0) c = own;
    if (known?.filmed[i]) continue;
    let r = 0;
    let g = 0;
    let b = 0;
    let total = 1e-12;
    for (let n = start[c]; n < start[c + 1]; n++) {
      const j = order[n] * 3;
      const w = 1 / ((at[j] - others.at[i * 3]) ** 2 + (at[j + 1] - others.at[i * 3 + 1]) ** 2 + (at[j + 2] - others.at[i * 3 + 2]) ** 2 + 1e-12);
      total += w;
      r += w * colour[j];
      g += w * colour[j + 1];
      b += w * colour[j + 2];
    }
    out[i * 3] = r / total;
    out[i * 3 + 1] = g / total;
    out[i * 3 + 2] = b / total;
  }
  return out;
}

/** `only` lists the points to take, or all. */
function together(parts: { points: Points; colour: Float32Array; size: number; only?: number[] }[]): Layer {
  const count = parts.reduce((sum, { points, only }) => sum + (only?.length ?? points.count), 0);
  const out: Layer = { points: { count, at: new Float32Array(count * 3), facing: new Float32Array(count * 3) }, colour: new Float32Array(count * 3), size: new Float32Array(count) };
  let to = 0;
  for (const { points, colour, size, only } of parts) {
    const many = only?.length ?? points.count;
    for (let n = 0; n < many; n++, to++) {
      const i = only ? only[n] : n;
      for (let k = 0; k < 3; k++) {
        out.points.at[to * 3 + k] = points.at[i * 3 + k];
        out.points.facing[to * 3 + k] = points.facing[i * 3 + k];
        out.colour[to * 3 + k] = colour[i * 3 + k];
      }
      out.size[to] = size;
    }
  }
  return out;
}
