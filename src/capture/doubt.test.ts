import { expect, it } from 'vitest';
import { Doubts } from './doubt';

const [width, height] = [54, 96];
/** A square of this many pixels a side, with its left side at `left`. */
const outline = (side: number, left = 10) => ({
  mask: side ? Uint8Array.from({ length: width * height }, (_, i) => (i % width >= left && i % width < left + side && Math.floor(i / width) >= 20 && Math.floor(i / width) < 20 + side ? 255 : 0)) : null,
  width, height, confidence: 1, around: null,
});
const last = (sides: (number | [number, number])[]) => {
  const doubts = new Doubts();
  return sides.map((s) => doubts.add(Array.isArray(s) ? outline(...s) : outline(s))).at(-1);
};

it('is content with an object that comes closer bit by bit, or is hidden for a moment', () => {
  expect(last([20, 20, 21, 22, 24, 26, 28, 30, 32])).toBeNull();
  expect(last([20, 20, 20, 20, 0, 0, 20])).toBeNull();
  expect(last([20, 20, 20, 20, 32, 20, 20])).toBeNull();
});

it('says when the outline suddenly takes something along or loses a part, and that goes on', () => {
  expect(last([20, 20, 20, 20, 32, 32])).toBeNull();
  expect(last([20, 20, 20, 20, 32, 32, 32])).toBe('grew');
  expect(last([20, 20, 20, 20, 12, 12, 12])).toBe('shrank');
});

it('says when the object is gone, and when it keeps reaching past the picture', () => {
  expect(last([20, 20, 0, 0, 0])).toBe('lost');
  expect(last([40, [40, 0], [40, 0], [40, 0], [40, 0]])).toBe('cut');
  // All of a small one would fit in, so nobody has to step back.
  expect(last([20, [20, 0], [20, 0], [20, 0], [20, 0]])).toBe('aside');
  expect(last([20, 20, 20, 20, [20, 0], [20, 0]])).toBeNull();
  // An arm was in the outline, and then no longer.
  expect(last([[40, 0], [40, 0], [40, 0], [40, 0], 20, 20, 20])).toBeNull();
});

/** Flat things such as a standing book, a phone or a picture frame: as tall as before, and narrower with every picture until only the edge shows. */
const standing = (width_: number) => ({
  mask: Uint8Array.from({ length: width * height }, (_, i) => (Math.abs((i % width) - 27) <= width_ / 2 && Math.floor(i / width) >= 20 && Math.floor(i / width) < 60 ? 255 : 0)),
  width, height, confidence: 1, around: null,
});

it('is content with a flat thing that is seen from the edge, and with its front coming back', () => {
  const doubts = new Doubts();
  const wide = (degrees: number) => 30 * Math.abs(Math.cos((degrees * Math.PI) / 180)) + 3;
  const all = Array.from({ length: 36 }, (_, i) => doubts.add(standing(wide(i * 10))));
  expect(all.filter(Boolean)).toEqual([]);
});

it('still says when most of a tall thing is lost at once', () => {
  const doubts = new Doubts();
  expect([30, 30, 30, 30, 6, 6, 6].map((w) => doubts.add(standing(w))).at(-1)).toBe('shrank');
});
