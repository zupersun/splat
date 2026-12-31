// Notices while filming when the outlines are probably wrong, so that the person
// can do something about it before the scan is over.

import type { Outline } from '../cutout/outliner';

/** `grew` and `shrank`: it suddenly took something along, or lost a part. `cut`: the object keeps reaching past the edge of the picture. `aside`: it does, though there is room for all of it. */
export type Doubt = 'lost' | 'grew' | 'shrank' | 'cut' | 'aside';

const INSIDE = 128;
/** One odd picture puts itself right, so it has to go on for this many. */
const IN_A_ROW = 3;
/** Compared with the pictures before those. Coming closer changes it too, but not this quickly. */
const JUMP = 1.8;
const BEFORE = 4;
/**
 * A book or a picture frame gets narrow when it is seen from the edge, and stays
 * as tall as before. That is no mistake, unless this much is gone or added from
 * one picture to the next.
 */
const AT_ONCE = 3;
const KEPT = 0.75;
/** Of the last so many pictures, this many show the object cut off. */
const LAST = 6;
const OFTEN = 4;
/** Smaller than this share of the picture, both ways, all of it fits in. */
const FITS = 0.6;
/** Pixels on the edge of the picture before it counts as cut off. */
const TOUCHING = 6;

interface Seen {
  area: number;
  wide: number;
  tall: number;
  cut: boolean;
  fits: boolean;
}

export class Doubts {
  private readonly seen: Seen[] = [];

  /** Give it every outline, in filming order. */
  add({ mask, width, height }: Outline): Doubt | null {
    let area = 0;
    let touching = 0;
    let [left, right, top, bottom] = [width, -1, height, -1];
    mask?.forEach((value, i) => {
      if (value < INSIDE) return;
      area++;
      const x = i % width;
      const y = Math.floor(i / width);
      [left, right, top, bottom] = [Math.min(left, x), Math.max(right, x), Math.min(top, y), Math.max(bottom, y)];
      if (x === 0 || x === width - 1 || i < width || i >= width * (height - 1)) touching++;
    });
    const [wide, tall] = [right - left + 1, bottom - top + 1];
    this.seen.push({ area, wide, tall, cut: touching > TOUCHING, fits: wide < width * FITS && tall < height * FITS });
    if (this.seen.length > BEFORE + IN_A_ROW) this.seen.shift();
    return this.judge();
  }

  private judge(): Doubt | null {
    const { seen } = this;
    const now = seen.slice(-IN_A_ROW);
    if (now.length < IN_A_ROW) return null;
    if (now.every(({ area }) => !area)) return 'lost';
    // An object that is cut off changes size by that alone.
    if (seen.slice(-LAST).filter(({ cut }) => cut).length >= OFTEN) return now.every(({ fits }) => fits) ? 'aside' : 'cut';
    // An arm that came along and ran out of the picture makes it larger for a while.
    const before = seen.slice(0, -IN_A_ROW).filter(({ area, cut }) => area > 0 && !cut);
    if (before.length < BEFORE) return null;
    const usual = middle(before.map(({ area }) => area));
    const grew = now.every(({ area }) => area > usual * JUMP);
    const shrank = now.every(({ area }) => area > 0 && area < usual / JUMP);
    if (!(grew || shrank) || showsItsEdge(before, now)) return null;
    return grew ? 'grew' : 'shrank';
  }
}

/** Bit by bit, and in one direction only. */
function showsItsEdge(before: Seen[], now: Seen[]): boolean {
  const all = [...before, ...now];
  if (all.some(({ area }, i) => i > 0 && change(area, all[i - 1].area) > AT_ONCE)) return false;
  const kept = (size: 'wide' | 'tall') => now.every((seen) => change(seen[size], middle(before.map((b) => b[size]))) < 1 / KEPT);
  return kept('wide') || kept('tall');
}

const change = (a: number, b: number) => Math.max(a / b, b / a);
const middle = (values: number[]) => [...values].sort((a, b) => a - b)[values.length >> 1];
