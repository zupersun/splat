import { expect, test } from 'vitest';
import { BUILD_VERSION, isCurrent } from './version';

const result = { stats: { pictures: 40 } };

test('a finished object is shown as it is, even when an older version made it', () => {
  expect(isCurrent({ attempts: 1, version: BUILD_VERSION, result }, 40)).toBe(true);
  expect(isCurrent({ attempts: 1, version: BUILD_VERSION - 1, result }, 40)).toBe(true);
});

test('it is built again once there are more pictures, unless the person kept it as it was', () => {
  expect(isCurrent({ attempts: 1, version: BUILD_VERSION, result }, 52)).toBe(false);
  expect(isCurrent({ attempts: 1, version: BUILD_VERSION, result, asIs: 52 }, 52)).toBe(true);
});

test('without an object there is something to build', () => {
  expect(isCurrent({ attempts: 1, version: BUILD_VERSION }, 40)).toBe(false);
});
