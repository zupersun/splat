// The object without thin parts that stick out, such as a drinking straw or an
// aerial. They say nothing about how it was turned, but they make the window
// around it larger, so that everything else on it is looked at less closely.

import { distanceToOutline } from './grid';
import type { Outline } from './shot';

const ON = 128;
/** Parts up to this wide are thin, in object sizes (the side of a square with its area). Most handles are wider. */
const THIN = 0.1;
/** How far from the thicker rest a thin part reaches at least, in widths. Corners do not. */
const LONG = 1.25;
/** From here on it is taken away. A square corner of the rest ends at 0.71. */
const ROOT = 0.75;
/** When more of the object than this is thin, it is a thin object. */
const MOSTLY = 0.2;
/** Less than this is a rough edge. */
export const A_PART = 0.01;
/** Nowhere wider than this, in its longest side, and all of it is thin, like the frame of glasses. */
const THIN_ALL_OVER = 0.12;

/** The same outline when nothing sticks out, or when hardly anything else is left. */
export function bodyOf(outline: Outline): Outline {
  const { body, share } = withoutThin(outline);
  return share > A_PART && share <= MOSTLY ? { ...outline, mask: body } : outline;
}

/** `share` is how much of the object is thin. */
export function withoutThin({ mask, width, height }: Outline): { body: Uint8Array; share: number } {
  let [left, top, right, bottom] = [width, height, -1, -1];
  let area = 0;
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i++) {
      if (mask[i] < ON) continue;
      area++;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      bottom = y;
    }
  }
  if (!area) return { body: mask, share: 0 };
  const thin = Math.max(2, THIN * Math.sqrt(area));
  // Distances are worked out in squares, so in the one around the object, which is much smaller than the picture.
  const size = Math.max(right - left, bottom - top) + 3;
  const square = new Uint8Array(size * size);
  /** From a place in the square to one in the picture, or -1. */
  const inPicture = (q: number) => {
    const [x, y] = [(q % size) + left - 1, Math.floor(q / size) + top - 1];
    return x < 0 || y < 0 || x >= width || y >= height ? -1 : y * width + x;
  };
  for (let q = 0; q < square.length; q++) square[q] = mask[inPicture(q)] ?? 0;
  const edge = distanceToOutline({ outline: square, size });
  if (edge.reduce((least, d) => Math.min(least, d), 0) * -2 < THIN_ALL_OVER * size) return { body: mask, share: 1 };
  const inner = Uint8Array.from(edge, (d) => (d <= -thin / 2 ? 255 : 0));
  const away = distanceToOutline({ outline: inner, size });
  const taking: number[] = [];
  for (let q = 0; q < square.length; q++) if (square[q] && away[q] > thin * LONG) taking.push(q);
  for (const q of taking) square[q] = 0;
  const body = mask.slice();
  let taken = 0;
  // From its end down to its root. The list grows on the way.
  for (const q of taking) {
    const i = inPicture(q);
    if (mask[i] >= ON) taken++;
    body[i] = 0;
    // The square has an empty rim, so its neighbours are never beyond it.
    for (const next of [q - 1, q + 1, q - size, q + size]) {
      if (!square[next] || away[next] <= thin * ROOT) continue;
      square[next] = 0;
      taking.push(next);
    }
  }
  return { body, share: taken / area };
}
