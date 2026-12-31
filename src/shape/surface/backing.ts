// How far other pictures back what a picture says about a spot, for guessed depths. A guess is smooth and sure of itself
// where it is wrong too, and only the other guesses can tell.

import type { View } from '../shot';

/** Looked at in squares of so many pixels. */
const SQUARE = 3;
/** The cosine between the directions of two pictures that see about the same, but not from the same place. */
const FAR = 0.7;
const NEAR = 0.995;
/** Two pictures agree about a spot up to this difference, in reaches, and do not from the second on. Beyond the third it is another part of the object. */
const SAME = 0.02;
const DIFFERS = 0.08;
const OTHER_PART = 0.4;
/** What a spot is worth that no other picture shows. */
const ALONE = 0.3;

/** For every pixel, from 0 to 1, how many of the other pictures that show the same spot put it at the same depth. */
export function backing(depths: Float32Array[], views: View[], reach: number): Float32Array[] {
  return views.map(({ size, camera: { R, t, f, cx, cy } }, i) => {
    const out = new Float32Array(size * size);
    const others = views.map((view, j) => ({ ...view, depth: depths[j], j })).filter(({ camera: w, j }) => {
      const cos = R[6] * w.R[6] + R[7] * w.R[7] + R[8] * w.R[8];
      return j !== i && cos >= FAR && cos <= NEAR;
    });
    for (let y = 0; y < size; y += SQUARE) {
      for (let x = 0; x < size; x += SQUARE) {
        const z = depths[i][Math.min(size - 1, y + 1) * size + Math.min(size - 1, x + 1)];
        if (!(z > 0)) continue;
        const a = ((x + 1.5 - cx) / f) * z - t[0];
        const b = ((y + 1.5 - cy) / f) * z - t[1];
        const c = z - t[2];
        const X = R[0] * a + R[3] * b + R[6] * c;
        const Y = R[1] * a + R[4] * b + R[7] * c;
        const Z = R[2] * a + R[5] * b + R[8] * c;
        let [agree, count] = [0, 0];
        for (const { camera: w, size: wide, depth } of others) {
          const d = w.R[6] * X + w.R[7] * Y + w.R[8] * Z + w.t[2];
          const u = Math.floor((w.f * (w.R[0] * X + w.R[1] * Y + w.R[2] * Z + w.t[0])) / d + w.cx);
          const v = Math.floor((w.f * (w.R[3] * X + w.R[4] * Y + w.R[5] * Z + w.t[1])) / d + w.cy);
          if (!(d > 0 && u >= 0 && v >= 0 && u < wide && v < wide)) continue;
          const there = depth[v * wide + u];
          const off = Math.abs(there - d) / reach;
          if (!there || off > OTHER_PART) continue;
          count++;
          agree += Math.max(0, Math.min(1, (DIFFERS - off) / (DIFFERS - SAME)));
        }
        const worth = count ? agree / count : ALONE;
        for (let q = y; q < Math.min(size, y + SQUARE); q++) out.fill(worth, q * size + x, q * size + Math.min(size, x + SQUARE));
      }
    }
    return out;
  });
}
