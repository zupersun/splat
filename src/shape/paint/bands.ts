// The object lies in another way in each round, so what is left of the light is different too. Every place is painted
// from the few pictures that show it best, and where those changed from one round to the next, that showed as a hard edge.
// So the broad colours of every round are brought to those of all together, as when photographs are joined to a panorama.
// Averages are compared with averages. Next to the paint itself they are blurred, and a cube got pale lines around its tiles.

import type { Points } from '../surface/surface';

/** What some pictures show of every point on average, as logarithms, and how much they show of it. */
export interface Average {
  log: Float32Array;
  weight: Float32Array;
}

/** What to add to the logarithms of some points, by point: red, green and blue. */
export type Broadly = (points: Points) => Float32Array;

/** Colours are compared over cells this wide, in steps. It is more than print is wide, and less than light takes to change. */
const CELL = 12;
/** The most that is changed, as a logarithm. */
const MOST = 0.7;
/** A place that is off by more than this counts for less, as a logarithm. Rounds can lie a little beside each other, and then the print of one is on plain colour in the other. */
const ODD = 0.6;
/** Ways that a surface faces: to and fro along each axis. Two sides that meet at an edge must not share their colours. */
const SIDES = 6;
/** Of every cell and side: how much there is, and red, green and blue. */
const NUMBERS = 4;
const PARTS = SIDES * NUMBERS;
/** Cells along each axis that a name has room for. */
const ROOM = 1024;

const nameOf = (x: number, y: number, z: number) => ((x + ROOM / 2) * ROOM + y + ROOM / 2) * ROOM + z + ROOM / 2;

/** What brings the broad colours that `some` pictures show to those that `all` do. `step` is the distance between neighbouring points. */
export function broadly({ count, at, facing }: Points, some: Average, all: Average, step: number): Broadly {
  const wide = step * CELL;
  const numbers = new Map<number, number>();
  const cells: number[] = [];
  // Neighbours follow each other, so most are in the cell of the one before.
  let last = NaN;
  let cell = 0;
  for (let i = 0; i < count; i++) {
    if (!some.weight[i]) continue;
    const name = nameOf(Math.floor(at[i * 3] / wide), Math.floor(at[i * 3 + 1] / wide), Math.floor(at[i * 3 + 2] / wide));
    if (name !== last) {
      last = name;
      const known = numbers.get(name);
      cell = known ?? numbers.size * PARTS;
      if (known === undefined) {
        numbers.set(name, cell);
        for (let c = 0; c < PARTS; c++) cells.push(0);
      }
    }
    let off = 0;
    for (let k = 0; k < 3; k++) off += (all.log[i * 3 + k] - some.log[i * 3 + k]) / 3;
    const likely = 1 / (1 + (off / ODD) ** 2) ** 2;
    for (let a = 0; a < 3; a++) {
      const to = facing[i * 3 + a];
      const part = cell + (a * 2 + (to > 0 ? 0 : 1)) * NUMBERS;
      const w = to * to * likely;
      cells[part] += w;
      for (let k = 0; k < 3; k++) cells[part + 1 + k] += w * (all.log[i * 3 + k] - some.log[i * 3 + k]);
    }
  }
  return ({ count, at, facing }) => {
    const change = new Float32Array(count * 3);
    const sum = new Float64Array(NUMBERS);
    const around = new Int32Array(8);
    let last = NaN;
    for (let i = 0; i < count; i++) {
      const x = at[i * 3] / wide - 0.5;
      const y = at[i * 3 + 1] / wide - 0.5;
      const z = at[i * 3 + 2] / wide - 0.5;
      const left = Math.floor(x);
      const low = Math.floor(y);
      const near = Math.floor(z);
      const name = nameOf(left, low, near);
      if (name !== last) {
        last = name;
        for (let c = 0; c < 8; c++) around[c] = numbers.get(nameOf(left + (c & 1), low + ((c >> 1) & 1), near + (c >> 2))) ?? -1;
      }
      sum.fill(0);
      for (let c = 0; c < 8; c++) {
        if (around[c] < 0) continue;
        const close = Math.abs(1 - (c & 1) - (x - left)) * Math.abs(1 - ((c >> 1) & 1) - (y - low)) * Math.abs(1 - (c >> 2) - (z - near));
        for (let a = 0; a < 3; a++) {
          const to = facing[i * 3 + a];
          const part = around[c] + (a * 2 + (to > 0 ? 0 : 1)) * NUMBERS;
          for (let n = 0; n < NUMBERS; n++) sum[n] += close * to * to * cells[part + n];
        }
      }
      if (sum[0]) for (let k = 0; k < 3; k++) change[i * 3 + k] = Math.max(-MOST, Math.min(MOST, sum[k + 1] / sum[0]));
    }
    return change;
  };
}
