import { expect, test } from 'vitest';
import { follow as followIn, greyOf, type Pin } from './pins';
import type { Small } from './spot';

const [WIDTH, HEIGHT] = [144, 256];
/** Something with soft spots all over, shifted, turned and grown around the middle. Right of `plainFrom` there is nothing on it. */
function picture(dx: number, dy: number, turn = 0, grown = 1, { plainFrom = Infinity, light = 0 } = {}): Small {
  const data = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
  for (let i = 0; i < WIDTH * HEIGHT; i++) {
    const [x, y] = [(i % WIDTH) - 72 - dx, Math.floor(i / WIDTH) - 128 - dy];
    const [u, v] = [(Math.cos(turn) * x + Math.sin(turn) * y) / grown, (Math.cos(turn) * y - Math.sin(turn) * x) / grown];
    data.fill((u > plainFrom ? 120 : 120 + 25 * Math.sin(u * 0.43 + 2 * Math.sin(v * 0.17)) * Math.cos(v * 0.37) + 30 * Math.sin(u * 0.13 - v * 0.19) + 30 * Math.sin(u * 0.07 + v * 0.1)) + light, i * 4, i * 4 + 3);
  }
  return { data, width: WIDTH, height: HEIGHT };
}
/** Where dots of a grid on it are then. */
const dots = (dx: number, dy: number, turn = 0, grown = 1) => new Map<number, Pin>(Array.from({ length: 25 }, (_, id) => {
  const [u, v] = [((id % 5) - 2) * 13, (Math.floor(id / 5) - 2) * 13];
  return [id, { x: 72 + dx + grown * (Math.cos(turn) * u - Math.sin(turn) * v), y: 128 + dy + grown * (Math.sin(turn) * u + Math.cos(turn) * v), facing: 1 }];
}));
/** With one guess. */
const follow = (before: Small, after: Small, from: Map<number, Pin>, to: Map<number, Pin>) => followIn(greyOf(before), greyOf(after), from, [to])!.pins;
const furthest = (found: Map<number, Pin>, real: Map<number, Pin>, some = (_: Pin) => true) =>
  Math.max(...[...real].filter(([, pin]) => some(pin)).map(([id, { x, y }]) => Math.hypot(found.get(id)!.x - x, found.get(id)!.y - y)));

test('dots go along with what is on the object, however it moves and wherever they were thought to be', () => {
  const real = dots(6.4, -3.7, 0.06, 1.04);
  const found = follow(picture(0, 0), picture(6.4, -3.7, 0.06, 1.04), dots(0, 0), dots(4.5, -2));
  expect(furthest(found, real)).toBeLessThan(0.3);
});

test('that it got lighter makes no difference', () => {
  const found = follow(picture(0, 0), picture(3, 1, 0, 1, { light: 25 }), dots(0, 0), dots(2, 0));
  expect(furthest(found, dots(3, 1))).toBeLessThan(0.3);
});

test('where there is nothing to see they go along with the others', () => {
  const plain = { plainFrom: 0 };
  const found = follow(picture(0, 0, 0, 1, plain), picture(5, 2, 0, 1, plain), dots(0, 0), dots(3.5, 1));
  expect(furthest(found, dots(5, 2))).toBeLessThan(0.6);
  expect(Math.max(...[...found].filter(([id]) => id % 5 === 4).map(([, { held }]) => held!))).toBeLessThan(0.1);
});

test('a hand in front of some does not take them along', () => {
  const after = picture(3, 0);
  for (let i = 0; i < WIDTH * HEIGHT; i++) if (i % WIDTH < 62) after.data.fill((i * 7919) % 256, i * 4, i * 4 + 3);
  const found = follow(picture(0, 0), after, dots(0, 0), dots(2.5, 0));
  expect(furthest(found, dots(3, 0))).toBeLessThan(1);
});

test('on something without any print they are where the shape has them', () => {
  const plain = { plainFrom: -Infinity };
  const found = follow(picture(0, 0, 0, 1, plain), picture(5, 0, 0, 1, plain), dots(0, 0), dots(4, 1));
  expect(furthest(found, dots(4, 1))).toBeLessThan(0.05);
});

test('of two guesses it takes the one that looks right', () => {
  const found = followIn(greyOf(picture(0, 0)), greyOf(picture(17, -10)), dots(0, 0), [dots(0, 0), dots(15, -9)])!;
  expect(found.guess).toBe(1);
  expect(furthest(found.pins, dots(17, -10))).toBeLessThan(0.3);
});

test('it says so when they are gone', () => {
  const other = picture(0, 0);
  for (let i = 0; i < WIDTH * HEIGHT; i++) other.data.fill((i * 7919) % 256, i * 4, i * 4 + 3);
  expect(followIn(greyOf(picture(0, 0)), greyOf(other), dots(0, 0), [dots(0, 0)])).toBeUndefined();
});

test('they are found after a quick move that nobody expected', () => {
  const found = follow(picture(0, 0), picture(21, -13), dots(0, 0), dots(0, 0));
  expect(furthest(found, dots(21, -13))).toBeLessThan(0.3);
});
