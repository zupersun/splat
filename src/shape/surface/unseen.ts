import type { Points } from './surface';

/** One number for a cell, as in gaps.ts. */
const ALONG = 2 ** 17;
const keyOf = (x: number, y: number, z: number) => (x * ALONG + y) * ALONG + z;
const STEPS = [-1, 0, 1].flatMap((x) => [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((z) => keyOf(x, y, z))));

/** The largest area in one piece that no picture shows, as a share of the surface. The side the object stands on counts too. */
export function largestUnseen({ count, at }: Points, filmed: Uint8Array, step: number): number {
  const cells = new Map<number, number>();
  for (let i = 0; i < count; i++) {
    if (filmed[i]) continue;
    const p = i * 3;
    const key = keyOf(Math.floor(at[p] / (step * 2)), Math.floor(at[p + 1] / (step * 2)), Math.floor(at[p + 2] / (step * 2)));
    cells.set(key, (cells.get(key) ?? 0) + 1);
  }
  let largest = 0;
  for (const start of cells.keys()) {
    let size = 0;
    const queue = [start];
    while (queue.length) {
      const key = queue.pop()!;
      const here = cells.get(key);
      if (here === undefined) continue;
      cells.delete(key);
      size += here;
      for (const away of STEPS) queue.push(key + away);
    }
    largest = Math.max(largest, size);
  }
  return count ? largest / count : 0;
}
