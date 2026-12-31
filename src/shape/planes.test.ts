import { expect, it } from 'vitest';
import { cornersOf } from './planes';

/** A disc in a picture of 270 by 480, whose outline is rounded off where the left edge cuts it. */
function disc(middle: number, radius: number, rounded = 0) {
  const [width, height] = [270, 480];
  const mask = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const tall = Math.sqrt(Math.max(0, radius ** 2 - (x - middle) ** 2)) - (x < rounded ? ((rounded - x) / rounded) ** 2 * radius * 0.5 : 0);
      if (Math.abs(y - 240) < tall) mask[y * width + x] = 255;
    }
  }
  return { mask, width, height };
}
const cutAt = (outline: ReturnType<typeof disc>) => {
  const { x, cutOff } = cornersOf(outline, 270);
  return Array.from(x).filter((_, i) => cutOff[i]);
};

it('does not take a corner for one of the object where the edge of the picture cut its outline and rounded it off', () => {
  const cut = disc(40, 60, 10);
  const { x, y, cutOff } = cornersOf(cut, 270);
  // The highest corner this side of the middle lies inside the picture, and is still not where the object ends.
  const beside = Array.from(x.keys()).filter((i) => x[i] < 10);
  expect(beside.length).toBeGreaterThan(2);
  expect(beside.every((i) => cutOff[i])).toBe(true);
  // On the other side it does end.
  expect(cutOff[y.indexOf(Math.min(...y))]).toBe(false);
  expect(cutOff[x.indexOf(Math.max(...x))]).toBe(false);
});

it('believes the corners of an outline that comes close to the edge but does not touch it', () => {
  expect(cutAt(disc(65, 60))).toEqual([]);
});
