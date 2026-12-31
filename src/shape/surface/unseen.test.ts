import { expect, it } from 'vitest';
import type { Points } from './surface';
import { largestUnseen } from './unseen';

/** The surface of a box, one point per step, and of which side each is. */
function box([x, y, z]: number[]) {
  const [at, side]: number[][] = [[], []];
  const add = (which: number, ...p: number[]) => { at.push(...p); side.push(which); };
  for (let a = 0; a <= x; a++) for (let b = 0; b <= y; b++) { add(0, a, b, 0); add(1, a, b, z); }
  for (let a = 0; a <= x; a++) for (let c = 1; c < z; c++) { add(2, a, 0, c); add(3, a, y, c); }
  for (let b = 1; b < y; b++) for (let c = 1; c < z; c++) { add(4, 0, b, c); add(5, x, b, c); }
  const points: Points = { count: side.length, at: Float32Array.from(at), facing: new Float32Array(at.length) };
  return { points, side };
}

it('finds the underside of a tall box, though it is a small part of it', () => {
  const { points, side } = box([20, 60, 20]);
  const share = largestUnseen(points, Uint8Array.from(side, (s) => (s === 2 ? 0 : 1)), 1);
  expect(share).toBeGreaterThan(0.06);
  expect(share).toBeLessThan(0.09);
});

it('does not add up gaps that lie apart', () => {
  const { points, side } = box([40, 40, 40]);
  // A tenth of all points, one here and there.
  const filmed = Uint8Array.from(side, (_, i) => { const p = i * 3; return [0, 1, 2].every((k) => points.at[p + k] % 12 < 2) ? 0 : 1; });
  expect(largestUnseen(points, filmed, 1)).toBeLessThan(0.01);
  expect(largestUnseen(points, new Uint8Array(points.count).fill(1), 1)).toBe(0);
});
