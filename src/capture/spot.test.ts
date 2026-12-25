import { expect, it } from 'vitest';
import { Spot } from './spot';

const [width, height] = [144, 256];
/** A striped object of 40 by 40 at the given place, on a table with a grain of its own that slides the other way. */
function scene(left: number, top: number, table = 0, there = true) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [u, v] = [x - left, y - top];
      const on = there && u >= 0 && v >= 0 && u < 40 && v < 40;
      data.set(on ? [u * 5, v * 5, (u + v) % 14 < 7 ? 200 : 20, 255] : [150, 110 + (((x + table) * 7) % 23), 70, 255], (y * width + x) * 4);
    }
  }
  return { data, width, height };
}
const outline = (left: number, top: number) => ({
  mask: Uint8Array.from({ length: 72 * 128 }, (_, i) => ((i % 72) * 2 >= left && (i % 72) * 2 < left + 40 && Math.floor(i / 72) * 2 >= top && Math.floor(i / 72) * 2 < top + 40 ? 255 : 0)),
  width: 72, height: 128, confidence: 1, around: null,
});

it('follows the object while the table slides the other way', () => {
  const spot = new Spot(scene(50, 100), outline(50, 100));
  let found: ReturnType<Spot['find']> = null;
  // Far at first, because the outline comes late.
  for (const [left, top, table] of [[70, 90, 20], [78, 86, 30], [81, 95, 45]]) found = spot.find(scene(left, top, table));
  expect(found!.dx * width).toBeCloseTo(31, 0);
  expect(found!.dy * width).toBeCloseTo(-5, 0);
});

it('says so while the object cannot be seen, and finds it again', () => {
  const spot = new Spot(scene(50, 100), outline(50, 100));
  spot.find(scene(56, 100));
  expect(spot.find(scene(0, 0, 0, false))).toBeNull();
  expect(spot.find(scene(60, 100))!.dx * width).toBeCloseTo(10, 0);
  expect(new Spot(scene(50, 100), { ...outline(0, 0), mask: null }).find(scene(56, 100))).toBeNull();
});

it('keeps up with a quick move, in the same look', () => {
  const spot = new Spot(scene(30, 100), outline(30, 100));
  spot.find(scene(32, 100));
  // More than a tenth of the width between two looks.
  expect(spot.find(scene(62, 104))!.dx * width).toBeCloseTo(32, 0);
});
