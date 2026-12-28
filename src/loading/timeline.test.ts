import { expect, it } from 'vitest';
import { builtAt, builtByScroll, BUILT, roundAt } from './timeline';

const steps = Array.from({ length: 60 * 60 }, (_, i) => builtAt(i / 60));

it('builds the object in real time, and leaves it standing', () => {
  expect(builtAt(0)).toBe(0);
  expect(builtAt(3)).toBe(3);
  for (const time of [BUILT, BUILT + 2, BUILT + 5]) expect(builtAt(time)).toBe(BUILT);
});

it('goes round without a jump', () => {
  for (let i = 1; i < steps.length; i++) expect(Math.abs(steps[i]! - steps[i - 1]!)).toBeLessThan(0.12);
  expect(Math.min(...steps.slice(60 * 8))).toBeLessThan(0.1);
});

it('begins the next round just when nothing of the last one is left', () => {
  const next = steps.findIndex((_, i) => roundAt(i / 60) === 1);
  expect(steps[next - 1]).toBeLessThan(0.1);
  expect(steps[next]).toBeLessThan(0.1);
});

it('builds with the scrolling: begun before it stands still, finished before it leaves', () => {
  const [screen, height] = [800, 2000];
  expect(builtByScroll(screen * 0.9, height, screen)).toBe(0);
  expect(builtByScroll(0, height, screen)).toBeGreaterThan(0.8);
  expect(builtByScroll(-(height - screen) * 0.8, height, screen)).toBeCloseTo(BUILT);
  expect(builtByScroll(-height, height, screen)).toBe(BUILT);
});
