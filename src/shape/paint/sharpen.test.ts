import { expect, it } from 'vitest';
import type { View } from '../shot';
import { sharpened } from './sharpen';

const SIZE = 12;
/** A picture that is grey as told, left to right, with the object in the first `wide` columns. */
const picture = (grey: (x: number) => number, wide = SIZE): View => ({
  size: SIZE,
  camera: null as never,
  rgb: Uint8ClampedArray.from({ length: SIZE * SIZE * 3 }, (_, i) => grey(Math.floor(i / 3) % SIZE)),
  outline: Uint8Array.from({ length: SIZE * SIZE }, (_, q) => (q % SIZE < wide ? 255 : 0)),
});
const row = ({ rgb }: View) => Array.from({ length: SIZE }, (_, x) => rgb[(5 * SIZE + x) * 3]);

it('makes a soft border steeper', () => {
  const soft = [60, 60, 60, 60, 60, 90, 150, 180, 180, 180, 180, 180];
  const made = row(sharpened(picture((x) => soft[x])));
  expect(made[6] - made[5]).toBeGreaterThan(1.3 * (150 - 90));
});

it('leaves even colours and even slopes as they are', () => {
  expect(row(sharpened(picture(() => 120)))).toEqual(Array(SIZE).fill(120));
  expect(row(sharpened(picture((x) => 20 + x * 10)))).toEqual(Array.from({ length: SIZE }, (_, x) => 20 + x * 10));
});

it('does not let what lies beside the object into its edge', () => {
  const made = row(sharpened(picture((x) => (x < 6 ? 100 : 250), 6)));
  expect(made.slice(0, 6)).toEqual(Array(6).fill(100));
});

it('leaves the picture that it is given alone', () => {
  const view = picture((x) => (x < 6 ? 50 : 200));
  const before = view.rgb.slice();
  sharpened(view);
  expect(view.rgb).toEqual(before);
});
