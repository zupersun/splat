// Finds roughly where an object went from one picture to the next, by looking
// for the same colours. For the outline model without a memory of its own.

import { INSIDE } from './masks';

/** Longest side, in pixels, of the pictures this works on. */
export const MOTION_PIXELS = 120;

export type Small = Pick<ImageData, 'data' | 'width' | 'height'>;

export interface Pattern {
  /** Colour samples, at their distance from the middle of the object. */
  samples: { dx: number; dy: number; r: number; g: number; b: number }[];
}
export interface Place {
  /** The middle of the object, in shares of the picture. */
  x: number;
  y: number;
}

/** Enough to recognise an object by, few enough to try everywhere. */
const SAMPLES = 150;
/** Other places are only looked at when the best one was wrong. */
const PLACES = 3;
/** Moving across the whole picture costs as much as this difference in colour, so near places win ties. */
const FAR = 25;
/** One wrong colour does not count more than this: parts get hidden and turned away. */
const MOST = 90;

/** `outline` is as large as the picture. Null without an object. */
export function patternOf({ data, width }: Small, outline: Uint8Array): (Pattern & Place) | null {
  const on: number[] = [];
  outline.forEach((v, i) => { if (v >= INSIDE) on.push(i); });
  if (!on.length) return null;
  const x = on.reduce((sum, i) => sum + (i % width), 0) / on.length;
  const y = on.reduce((sum, i) => sum + Math.floor(i / width), 0) / on.length;
  const step = Math.max(1, on.length / SAMPLES);
  const samples = Array.from({ length: Math.floor(on.length / step) }, (_, n) => {
    const i = on[Math.floor(n * step)];
    return { dx: (i % width) - x, dy: Math.floor(i / width) - y, r: data[i * 4], g: data[i * 4 + 1], b: data[i * 4 + 2] };
  });
  return { samples, x: (x + 0.5) / width, y: (y + 0.5) / (outline.length / width) };
}

/** The likeliest places, best first, and where the object was if that is not one of them. */
export function locate(pattern: Pattern & Place, { data, width, height }: Small): Place[] {
  const [fromX, fromY] = [pattern.x * width, pattern.y * height];
  const costs = new Float32Array(width * height);
  for (let i = 0; i < costs.length; i++) {
    const [x, y] = [i % width, Math.floor(i / width)];
    let sum = 0;
    for (const { dx, dy, r, g, b } of pattern.samples) {
      const u = Math.round(x + dx);
      const v = Math.round(y + dy);
      if (u < 0 || v < 0 || u >= width || v >= height) sum += MOST;
      else {
        const at = (v * width + u) * 4;
        sum += Math.min(MOST, Math.abs(data[at] - r) + Math.abs(data[at + 1] - g) + Math.abs(data[at + 2] - b));
      }
    }
    costs[i] = sum / pattern.samples.length + (FAR * Math.hypot(x + 0.5 - fromX, y + 0.5 - fromY)) / height;
  }
  const apart = Math.max(3, Math.max(...pattern.samples.map(({ dx, dy }) => Math.hypot(dx, dy))) * 0.7);
  const near = (x: number, y: number, { x: px, y: py }: Place) => Math.hypot(x - px * width, y - py * height) < apart;
  const places: Place[] = [];
  while (places.length < PLACES) {
    let best = -1;
    costs.forEach((cost, i) => {
      if ((best < 0 || cost < costs[best]) && !places.some((p) => near((i % width) + 0.5, Math.floor(i / width) + 0.5, p))) best = i;
    });
    if (best < 0) break;
    places.push({ x: ((best % width) + 0.5) / width, y: (Math.floor(best / width) + 0.5) / height });
  }
  if (!places.some((p) => near(fromX, fromY, p))) places.push({ x: pattern.x, y: pattern.y });
  return places;
}
