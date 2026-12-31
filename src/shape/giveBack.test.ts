import { expect, test } from 'vitest';
import { giveBack } from './giveBack';

const side = 20;
const at = (x: number, y: number, z: number) => (z * side + y) * side + x;
const filled = (value: number) => new Float32Array(side ** 3).fill(value);

test('takes back what was cut away around a lost place, less and less further out', () => {
  const now = { voted: filled(0.6), held: filled(1) };
  giveBack(now, { voted: filled(-0.4), held: filled(0.5) }, [at(10, 10, 10)], side);
  expect(now.voted[at(10, 10, 10)]).toBeCloseTo(-0.4);
  expect(now.held[at(10, 10, 10)]).toBeCloseTo(0.5);
  const outwards = [2, 3, 4, 5, 6].map((d) => now.voted[at(10 + d, 10, 10)]);
  expect(outwards).toEqual([...outwards].sort((a, b) => a - b));
  expect(outwards.at(-1)).toBeCloseTo(0.6);
  expect(now.voted[at(2, 2, 2)]).toBeCloseTo(0.6);
});

test('never takes anything away', () => {
  const now = { voted: filled(-0.8), held: filled(1) };
  giveBack(now, { voted: filled(0.3), held: filled(0.1) }, [at(10, 10, 10)], side);
  expect(now.voted.every((v) => v === Math.fround(-0.8))).toBe(true);
  expect(now.held.every((v) => v === 1)).toBe(true);
});

test('stays within the grid at its border', () => {
  const now = { voted: filled(0.6), held: filled(1) };
  giveBack(now, { voted: filled(-0.4), held: filled(1) }, [at(0, 10, 10)], side);
  expect(now.voted[at(0, 10, 10)]).toBeCloseTo(-0.4);
  expect(now.voted[at(side - 1, 9, 10)]).toBeCloseTo(0.6);
});
