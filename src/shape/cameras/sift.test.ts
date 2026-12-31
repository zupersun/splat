import { expect, it, test } from 'vitest';
import { detectSift } from 'splat.js/sift';

test('the feature detector can be loaded from Splat.js', () => {
  expect(detectSift(new Float32Array(64 * 64), 64, 64, 10, 0, 1).n).toBe(0);
});

it('counts from the middle of the first pixel, which features.ts allows for', () => {
  const picture = Float32Array.from({ length: 80 * 80 }, (_, i) => Math.exp(-(((i % 80) - 40) ** 2 + (Math.floor(i / 80) - 30) ** 2) / 18));
  const { n, x, y } = detectSift(picture, 80, 80, 10, 0, 1);
  expect(n).toBeGreaterThan(0);
  expect(x[0]).toBeCloseTo(40, 1);
  expect(y[0]).toBeCloseTo(30, 1);
});
