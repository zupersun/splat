import { expect, it } from 'vitest';
import { DoubleTap } from './doubleTap';

it('hears two quick taps in one place', () => {
  const taps = new DoubleTap();
  expect(taps.tap(100, 100, 1000)).toBe(false);
  expect(taps.tap(110, 95, 1250)).toBe(true);
  // A third tap starts over.
  expect(taps.tap(110, 95, 1400)).toBe(false);
});

it('ignores slow taps and taps in different places', () => {
  const taps = new DoubleTap();
  taps.tap(100, 100, 1000);
  expect(taps.tap(100, 100, 1600)).toBe(false);
  expect(taps.tap(300, 100, 1700)).toBe(false);
});
