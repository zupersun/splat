// Splats are soft discs that overlap, so whatever is painted with them comes out blurred.
// By how much is known beforehand, so the pictures are made that much too sharp.

import type { View } from '../shot';

/** How much of the difference to each of its four neighbours is added to a pixel. */
const SHARE = 0.5;
/** From this on, of 255, a pixel is on the object. */
const ON = 128;

/** A sharper copy. What lies beside the object does not count, or its edge would get a rim. */
export function sharpened(view: View): View {
  const { size, rgb, outline } = view;
  const row = size * 3;
  const out = rgb.slice();
  // Runs for every pixel of every picture, so it makes no lists.
  for (let y = 1; y < size - 1; y++) {
    for (let x = 1; x < size - 1; x++) {
      const q = y * size + x;
      if (outline[q] < ON) continue;
      const left = outline[q - 1] < ON ? 0 : 3;
      const right = outline[q + 1] < ON ? 0 : 3;
      const above = outline[q - size] < ON ? 0 : row;
      const below = outline[q + size] < ON ? 0 : row;
      for (let i = q * 3; i < q * 3 + 3; i++) out[i] = rgb[i] + SHARE * (4 * rgb[i] - rgb[i - left] - rgb[i + right] - rgb[i - above] - rgb[i + below]);
    }
  }
  return { ...view, rgb: out };
}
