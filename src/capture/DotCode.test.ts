import { expect, it } from 'vitest';
import { COMES, dotsOf, wayOf } from './DotCode';

it('has the code there within half a second, with every dot in its place', () => {
  expect(COMES).toBeLessThanOrEqual(500);
  for (const late of [0, 0.5, 1]) {
    expect(wayOf(0, late)).toBe(0);
    expect(wayOf(1, late)).toBe(1);
  }
});

it('makes a dot for every light square, and none for a dark one', () => {
  const dots = dotsOf([[true, false], [false, false]]);
  expect(dots.map(({ x, y }) => [x, y])).toEqual([[1, 0], [0, 1], [1, 1]]);
});
