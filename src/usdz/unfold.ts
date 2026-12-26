// Unfolds a mesh into flat patches and packs them into one square picture. A
// patch is a stretch of the surface that can be seen from one of six sides
// without covering itself, so nothing in it is much distorted.

import type { Mesh } from './mesh';

export interface Unfolded {
  /** x, y, z of every corner. Corners at the edge of a patch are there more than once. */
  at: Float32Array;
  /** Where each corner is in the picture, in pixels from the top left. */
  spot: Float32Array;
  quads: Uint32Array;
  /** Pixels a side. */
  size: number;
}

/** A face may join a patch while it looks this much towards the patch's side, as a cosine. */
const TOWARDS = 0.45;
/** Two layers of a patch may not lie over each other. Closer than this, in average face lengths, it is the same layer. */
const LAYER = 1.5;
/** Pixels between patches, so that none shines through into another. */
const GAP = 4;

export function unfold({ at, quads }: Mesh, size: number): Unfolded {
  const count = quads.length / 4;
  const facing = new Float32Array(count * 3);
  let length = 0;
  for (let f = 0; f < count; f++) {
    const [a, b, c, d] = [0, 1, 2, 3].map((n) => quads[f * 4 + n] * 3);
    const [p, q] = [[0, 1, 2].map((k) => at[c + k] - at[a + k]), [0, 1, 2].map((k) => at[d + k] - at[b + k])];
    const n = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
    const long = Math.hypot(...n) || 1;
    for (let k = 0; k < 3; k++) facing[f * 3 + k] = n[k] / long;
    length += Math.sqrt(long / 2) / count;
  }
  const next = neighboursOf(quads);
  const patchOf = new Int32Array(count).fill(-1);
  const patches: { axis: number; faces: number[]; low: [number, number]; high: [number, number] }[] = [];
  const mostly = (f: number) => [0, 1, 2].reduce((best, k) => (Math.abs(facing[f * 3 + k]) > Math.abs(facing[f * 3 + best]) ? k : best), 0);
  // The faces that look most clearly one way start patches first, and slanted ones join them.
  const order = Array.from({ length: count }, (_, f) => f).sort((f, g) => Math.abs(facing[g * 3 + mostly(g)]) - Math.abs(facing[f * 3 + mostly(f)]));
  for (const start of order) {
    if (patchOf[start] >= 0) continue;
    const axis = mostly(start);
    const sign = Math.sign(facing[start * 3 + axis]) || 1;
    const [u, v] = [(axis + 1) % 3, (axis + 2) % 3];
    const id = patches.length;
    const faces = [start];
    patchOf[start] = id;
    const layers = new Map<string, number>();
    const middle = (f: number, k: number) => [0, 1, 2, 3].reduce((sum, n) => sum + at[quads[f * 4 + n] * 3 + k], 0) / 4;
    const isFree = (f: number) => {
      const place = `${Math.floor(middle(f, u) / length)},${Math.floor(middle(f, v) / length)}`;
      const height = middle(f, axis);
      const there = layers.get(place);
      if (there !== undefined && Math.abs(there - height) > LAYER * length) return false;
      if (there === undefined) layers.set(place, height);
      return true;
    };
    isFree(start);
    for (let n = 0; n < faces.length; n++) {
      for (let e = 0; e < 4; e++) {
        const g = next[faces[n] * 4 + e];
        if (g < 0 || patchOf[g] >= 0 || facing[g * 3 + axis] * sign < TOWARDS || !isFree(g)) continue;
        patchOf[g] = id;
        faces.push(g);
      }
    }
    const [low, high]: [number, number][] = [[Infinity, Infinity], [-Infinity, -Infinity]];
    for (const f of faces) for (let n = 0; n < 4; n++) [u, v].forEach((k, j) => {
      const p = at[quads[f * 4 + n] * 3 + k];
      low[j] = Math.min(low[j], p);
      high[j] = Math.max(high[j], p);
    });
    patches.push({ axis, faces, low, high });
  }

  const { scale, corner } = pack(patches.map(({ low, high }) => [high[0] - low[0], high[1] - low[1]]), size);
  const [corners, spots]: number[][] = [[], []];
  const out = new Uint32Array(quads.length);
  patches.forEach(({ axis, faces, low }, id) => {
    const known = new Map<number, number>();
    for (const f of faces) {
      for (let n = 0; n < 4; n++) {
        const old = quads[f * 4 + n];
        let now = known.get(old);
        if (now === undefined) {
          known.set(old, (now = corners.length / 3));
          corners.push(at[old * 3], at[old * 3 + 1], at[old * 3 + 2]);
          spots.push(corner[id][0] + (at[old * 3 + ((axis + 1) % 3)] - low[0]) * scale, corner[id][1] + (at[old * 3 + ((axis + 2) % 3)] - low[1]) * scale);
        }
        out[f * 4 + n] = now;
      }
    }
  });
  return { at: Float32Array.from(corners), spot: Float32Array.from(spots), quads: out, size };
}

/** For every edge of every face, the face on its other side, or -1. */
function neighboursOf(quads: Uint32Array): Int32Array {
  const next = new Int32Array(quads.length).fill(-1);
  const open = new Map<number, number>();
  const most = quads.reduce((a, b) => Math.max(a, b), 0) + 1;
  for (let e = 0; e < quads.length; e++) {
    const f = Math.floor(e / 4);
    const [a, b] = [quads[e], quads[f * 4 + ((e + 1) % 4)]];
    const key = Math.min(a, b) * most + Math.max(a, b);
    const other = open.get(key);
    if (other === undefined) open.set(key, e);
    else {
      next[e] = Math.floor(other / 4);
      next[other] = f;
      open.delete(key);
    }
  }
  return next;
}

/** Puts rectangles on shelves, as large as they all fit. */
function pack(sizes: [number, number][], size: number): { scale: number; corner: [number, number][] } {
  const order = sizes.map((_, i) => i).sort((a, b) => sizes[b][1] - sizes[a][1]);
  const placed = (scale: number): [number, number][] | null => {
    const corner: [number, number][] = [];
    let [x, y, shelf] = [GAP, GAP, 0];
    for (const i of order) {
      const [w, h] = sizes[i].map((v) => Math.ceil(v * scale) + GAP);
      if (x + w > size) [x, y, shelf] = [GAP, y + shelf, 0];
      if (x + w > size || y + h > size) return null;
      corner[i] = [x, y];
      x += w;
      shelf = Math.max(shelf, h);
    }
    return corner;
  };
  let [low, high] = [0, size / Math.max(...sizes.flat())];
  for (let round = 0; round < 24; round++) {
    const middle = (low + high) / 2;
    if (placed(middle)) low = middle;
    else high = middle;
  }
  const corner = placed(low);
  if (!corner) throw new Error('too many patches for one picture');
  return { scale: low, corner };
}
