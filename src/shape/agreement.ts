// How well depths of different pictures agree. Measured depths go wrong together on plain and shiny sides, and guessed
// ones on fine detail, and both show in what the other pictures of the same spot say.

import type { View } from './shot';

/** One spot in so many pixels, across and down, is looked up in the other pictures. It and what it meets lie at least this far inside the outline. */
const [EVERY, INSIDE] = [9, -4];
/** Pictures from nearly the same place agree about anything, and those from far apart see other sides: the cosine between their directions. */
const [FAR, NEAR] = [0.7, 0.995];
/** What differs by more than this, in reaches, is another part of the object. */
const OTHER_PART = 0.4;
/** Guessed pictures may each be nearer or farther by a little. That is found in so many rounds. */
const ROUNDS = 12;
/** Fewer spots than this say nothing. */
const FEWEST = 100;

/** By how much two pictures differ about a spot in the middle, in reaches. Infinity when too little can be compared. `mayShift` moves every picture to where it agrees best. */
export function disagreement(depths: Float32Array[], views: View[], edges: Float32Array[], reach: number, mayShift: boolean): number {
  const shifts = new Float64Array(views.length);
  let middle = Infinity;
  for (let round = 0; round < (mayShift ? ROUNDS : 1); round++) {
    const all: number[] = [];
    const wanted = views.map((view, i) => {
      const { size, camera: { R, t, f, cx, cy } } = view;
      const others = views.map((other, j) => ({ other, j })).filter(({ other: { camera: w }, j }) => {
        const cos = R[6] * w.R[6] + R[7] * w.R[7] + R[8] * w.R[8];
        return j !== i && cos >= FAR && cos <= NEAR;
      });
      const off: number[] = [];
      for (let y = EVERY >> 1; y < size; y += EVERY) {
        for (let x = EVERY >> 1; x < size; x += EVERY) {
          const q = y * size + x;
          if (edges[i][q] > INSIDE || !(depths[i][q] > 0)) continue;
          const z = depths[i][q] + shifts[i];
          const a = ((x + 0.5 - cx) / f) * z - t[0];
          const b = ((y + 0.5 - cy) / f) * z - t[1];
          const c = z - t[2];
          const X = R[0] * a + R[3] * b + R[6] * c;
          const Y = R[1] * a + R[4] * b + R[7] * c;
          const Z = R[2] * a + R[5] * b + R[8] * c;
          for (const { other: { size: wide, camera: w }, j } of others) {
            const d = w.R[6] * X + w.R[7] * Y + w.R[8] * Z + w.t[2];
            const u = Math.floor((w.f * (w.R[0] * X + w.R[1] * Y + w.R[2] * Z + w.t[0])) / d + w.cx);
            const v = Math.floor((w.f * (w.R[3] * X + w.R[4] * Y + w.R[5] * Z + w.t[1])) / d + w.cy);
            if (!(d > 0 && u >= 0 && v >= 0 && u < wide && v < wide)) continue;
            const p = v * wide + u;
            if (edges[j][p] > INSIDE || !(depths[j][p] > 0)) continue;
            const by = depths[j][p] + shifts[j] - d;
            if (Math.abs(by) > OTHER_PART * reach) continue;
            off.push(by);
            all.push(Math.abs(by));
          }
        }
      }
      return off.length ? median(off) : 0;
    });
    if (all.length < FEWEST) return Infinity;
    middle = median(all) / reach;
    if (mayShift) wanted.forEach((by, i) => (shifts[i] += by / 2));
  }
  return middle;
}

const median = (list: number[]) => Float64Array.from(list).sort()[list.length >> 1];
