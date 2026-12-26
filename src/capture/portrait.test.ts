import { expect, it } from 'vitest';
import { alike, portraitOf, type Portrait } from './portrait';

const [width, height] = [135, 240];
type Colour = [number, number, number];
const TABLE: Colour = [150, 120, 90];

/** A box with stripes on a table. `at` is its middle, and `covered` the share that something of this colour hides from the left. */
function picture({ at = [67, 120], size = 40, stripes = [[200, 40, 40], [240, 220, 60]] as Colour[], light = 1, covered = 0 } = {}): Portrait | null {
  const rgba = new Uint8ClampedArray(width * height * 4);
  const mask = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const [u, v] = [(x - at[0]) / size + 0.5, (y - at[1]) / size + 0.5];
    const isOn = u >= covered && u < 1 && v >= 0 && v < 1;
    const colour = isOn ? stripes[Math.floor(u * 4) % stripes.length] : TABLE;
    rgba.set([...colour.map((c) => c * light), 255], (y * width + x) * 4);
    mask[y * width + x] = isOn ? 255 : 0;
  }
  return portraitOf(rgba, mask, width, height);
}
const plain = picture()!;

it('knows the same view again, wherever in the picture it is, how large and in what light', () => {
  expect(alike(plain, picture({ at: [50, 150] })!)).toBeGreaterThan(0.9);
  expect(alike(plain, picture({ size: 48 })!)).toBeGreaterThan(0.85);
  expect(alike(plain, picture({ light: 0.7 })!)).toBeGreaterThan(0.95);
});

it('sees that something covers a part, without knowing what it is', () => {
  expect(alike(plain, picture({ covered: 0.3 })!)).toBeLessThan(0.75);
});

it('sees another side by its colours', () => {
  expect(alike(plain, picture({ stripes: [[40, 60, 200], [230, 230, 230], [30, 30, 30]] })!)).toBeLessThan(0.6);
});

it('goes by the outline when the object has one colour', () => {
  const white = { stripes: [[230, 230, 230]] as Colour[] };
  expect(alike(picture(white)!, picture({ ...white, light: 0.95 })!)).toBeGreaterThan(0.95);
  expect(alike(picture(white)!, picture({ ...white, covered: 0.3 })!)).toBeLessThan(0.75);
});

it('says nothing without an object', () => {
  expect(picture({ size: 2 })).toBeNull();
});

it('knows the same view again when the phone was rolled in between', () => {
  /** Two stripes, a dark one above. Rolled by a quarter, the phone sees it to the left. */
  const flag = (isDark: (x: number, y: number) => boolean, up?: [number, number, number]) => {
    const rgba = new Uint8ClampedArray(width * height * 4);
    const mask = new Uint8Array(width * height);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const [u, v] = [x - 67, y - 120];
      if (Math.max(Math.abs(u), Math.abs(v)) > 20) continue;
      mask[y * width + x] = 255;
      rgba.set(isDark(u, v) ? [40, 40, 60, 255] : [230, 200, 90, 255], (y * width + x) * 4);
    }
    return portraitOf(rgba, mask, width, height, up)!;
  };
  const upright = flag((_, v) => v < 0, [0, -1, 0]);
  expect(alike(upright, flag((_, v) => v < 0))).toBeCloseTo(1, 2);
  const rolled = flag((u) => u < 0, [-1, 0, 0]);
  expect(alike(upright, rolled)).toBeGreaterThan(0.93);
  expect(alike(upright, flag((u) => u < 0))).toBeLessThan(0.6);
});
