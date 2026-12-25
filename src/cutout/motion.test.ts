import { expect, it } from 'vitest';
import { locate, patternOf, type Small } from './motion';

/** A noisy grey table with a two-coloured object on it. */
function scene(x: number, y: number, side: number): Small {
  const [width, height] = [68, 120];
  const data = new Uint8ClampedArray(width * height * 4);
  for (let v = 0; v < height; v++) {
    for (let u = 0; u < width; u++) {
      const on = Math.abs(u + 0.5 - x) < side / 2 && Math.abs(v + 0.5 - y) < side / 2;
      const colour = on ? (v + 0.5 < y ? [220, 60, 30] : [240, 235, 220]) : [120, 110, 100].map((c) => c + ((u * 7 + v * 13) % 9));
      data.set([...colour, 255], (v * width + u) * 4);
    }
  }
  return { data, width, height };
}
function outline({ width, height }: Small, x: number, y: number, side: number) {
  return Uint8Array.from({ length: width * height }, (_, i) => (Math.abs((i % width) + 0.5 - x) < side / 2 && Math.abs(Math.floor(i / width) + 0.5 - y) < side / 2 ? 255 : 0));
}

it('finds where the object went', () => {
  const before = scene(20, 40, 16);
  const pattern = patternOf(before, outline(before, 20, 40, 16))!;
  const [found] = locate(pattern, scene(45, 70, 16));
  expect(Math.abs(found.x - 45 / 68)).toBeLessThan(0.02);
  expect(Math.abs(found.y - 70 / 120)).toBeLessThan(0.02);
});

it('has no pattern without an object', () => {
  const picture = scene(30, 60, 16);
  expect(patternOf(picture, new Uint8Array(68 * 120))).toBeNull();
});

it('also offers other places, among them where the object was', () => {
  const before = scene(20, 40, 16);
  const pattern = patternOf(before, outline(before, 20, 40, 16))!;
  const places = locate(pattern, scene(45, 70, 16));
  expect(places.length).toBeGreaterThan(1);
  expect(places.some(({ x, y }) => Math.hypot(x * 68 - 20, y * 120 - 40) < 8)).toBe(true);
  for (const [i, a] of places.entries()) for (const b of places.slice(0, i)) expect(Math.hypot((a.x - b.x) * 68, (a.y - b.y) * 120)).toBeGreaterThan(6);
});
