// Tells the holes that depths bore into a mirror from real hollows, such as the inside of a chrome cup. What shows on a
// mirror lies behind it, for every picture somewhere else. So each measures another depth, those that stop early say
// nothing about what is behind, and the few that go deepest dig a cave that nobody else sees the bottom of. Into a real
// hollow the pictures look, and see its bottom.

import type { DepthMap } from './depth';
import type { Grid } from '../grid';
import type { Surface } from './agree';
import { positionOf } from '../vec';

/** Holes below this share of the object are too small to be the inside of anything, and may be filled in any case. */
const SMALL = 0.02;
/**
 * The share of the depths that must end at the bottom of a hollow. In three scans of two chrome cases, each also built eight
 * times with a third of its pictures left out, it was 0.12 to 0.34 in holes that were none, but for one small one with 0.50.
 * In two drawn chrome cups it was 0.44 to 0.50. No real one was filmed yet.
 */
const SEEN = 0.39;
/** How far a depth may be from the bottom, in reaches, and how flat it may be seen, as a cosine. */
const NEAR = 0.03;
const SQUARE = 0.35;
/** As in `surface.ts`: when a depth is clear, and what it is worth by how many neighbours agree with it. */
const [CLEAR, WORTH] = [0.12, [0.05, 0.35, 1]];
/** Points that are looked at on each bottom. */
const LOOKED_AT = 1500;

/** For every hole, whether the depths bored it. `bottoms` are the points of the surface in them, `sizes` their cubes, and `whole` those of the object. */
export function boredInto(bottoms: Surface[], sizes: number[], whole: number, maps: DepthMap[], { origin, cell }: Grid, reach: number): boolean[] {
  const eyes = maps.map(({ view }) => positionOf(view.camera));
  return bottoms.map(({ count, at, facing }, n) => {
    if (sizes[n] < SMALL * whole) return true;
    let [near, all] = [0, 0];
    for (let i = 0; i < count; i += Math.ceil(count / LOOKED_AT)) {
      const x = origin[0] + (at[i * 3] + 0.5) * cell;
      const y = origin[1] + (at[i * 3 + 1] + 0.5) * cell;
      const z = origin[2] + (at[i * 3 + 2] + 0.5) * cell;
      for (let j = 0; j < maps.length; j++) {
        const { view: { camera: { R, t, f, cx, cy }, size }, depth, clear, agree } = maps[j];
        const dx = eyes[j][0] - x;
        const dy = eyes[j][1] - y;
        const dz = eyes[j][2] - z;
        if (dx * facing[i * 3] + dy * facing[i * 3 + 1] + dz * facing[i * 3 + 2] < SQUARE * Math.sqrt(dx * dx + dy * dy + dz * dz)) continue;
        const d = R[6] * x + R[7] * y + R[8] * z + t[2];
        const u = Math.floor((f * (R[0] * x + R[1] * y + R[2] * z + t[0])) / d + cx);
        const v = Math.floor((f * (R[3] * x + R[4] * y + R[5] * z + t[1])) / d + cy);
        if (!(u >= 0 && v >= 0 && u < size && v < size)) continue;
        const q = v * size + u;
        if (!depth[q]) continue;
        const worth = Math.min(1, clear[q] / CLEAR) ** 2 * WORTH[Math.min(2, agree[q])];
        all += worth;
        if (Math.abs(depth[q] - d) < NEAR * reach) near += worth;
      }
    }
    return near < SEEN * all;
  });
}
