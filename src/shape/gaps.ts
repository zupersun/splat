// What to do with parts of the surface that no picture shows.

import type { Paint } from './paint';
import type { Place } from './place';
import type { Points } from './surface';
import { percentile } from './vec';

/** For the back of flat things, which was never filmed: plainly not a colour of the object, but not an eyesore. */
export const UNFILMED = [0.16, 0.16, 0.17];
/** Only points this close to the lowest ones, in steps, are the side it stands on. */
const BASE = 5;
/** And only what faces down by this cosine. The rounded rim takes the colour above it, so that the plain part ends in a clean line and shows from below only. */
const DOWN = -0.8;
/** With more than this share of it filmed, it is a side like the others. */
const FILMED = 0.5;
/** The plain colour of that side, and of others that nobody filmed: the colours around it, this much of them left, and this dark, like a shadow, but never darker than the last. */
const [TINT, SHADE, DARKEST] = [0.4, 0.45, 0.16];
/**
 * An unfilmed area larger than this share of the surface is a side that nobody filmed, not a
 * gap. With 0.2, the back of a mug that was filmed from one side only was smeared with its print.
 */
const WHOLE_SIDE = 0.05;
/** Colour creeps this many neighbourhoods into a gap. On a side it fades into the plain colour that soon, which is about 6% of an object's size. */
const [REACH, FADE] = [40, 12];
/** One number for a cell. Far fewer cells than this lie along any side of an object. */
const ALONG = 2 ** 17;
const keyOf = (x: number, y: number, z: number) => (x * ALONG + y) * ALONG + z;
/** From a cell to those around it, itself included. */
const STEPS = [-1, 0, 1].flatMap((x) => [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((z) => keyOf(x, y, z))));

/**
 * Small gaps take the colour around them. The side the object stands on gets a plain
 * colour, and so does any other that nobody filmed. What it looks like would be a guess,
 * but left open the object was a broken shell from behind. Returns the share of the
 * surface in such other sides.
 */
export function fillGaps({ count, at, facing }: Points, { colour, filmed }: Paint, { up }: Pick<Place, 'up'>, step: number): number {
  const height = new Float32Array(count);
  for (let i = 0; i < count; i++) height[i] = at[i * 3] * up[0] + at[i * 3 + 1] * up[1] + at[i * 3 + 2] * up[2];
  const lowest = percentile(height, 0.01);
  const isBase = (i: number) => height[i] < lowest + step * BASE && facing[i * 3] * up[0] + facing[i * 3 + 1] * up[1] + facing[i * 3 + 2] * up[2] < DOWN;

  const cells = new Map<number, number>();
  const members: number[][] = [];
  const keys: number[] = [];
  const cellOf = new Int32Array(count);
  for (let i = 0; i < count; i++) {
    const key = keyOf(Math.floor(at[i * 3] / (step * 2)), Math.floor(at[i * 3 + 1] / (step * 2)), Math.floor(at[i * 3 + 2] / (step * 2)));
    let c = cells.get(key);
    if (c === undefined) {
      cells.set(key, (c = members.length));
      members.push([]);
      keys.push(key);
    }
    members[c].push(i);
    cellOf[i] = c;
  }
  const around: (number[] | undefined)[] = [];
  /** The cells next to one, itself included. */
  const nextTo = (c: number) => (around[c] ??= STEPS.map((away) => cells.get(keys[c] + away)).filter((n) => n !== undefined));

  const base = new Uint8Array(count);
  const coloured = filmed.slice();
  /** How much of the plain colour there is in the colour that crept in. */
  const plainness = new Float32Array(count);
  /** Cells in which something got its colour in the last round. Only next to those can anything change. */
  let fresh = new Set<number>();
  let [below, shown] = [0, 0];
  for (let i = 0; i < count; i++) {
    if (filmed[i]) fresh.add(cellOf[i]);
    if (!isBase(i)) continue;
    below++;
    if (filmed[i]) shown++;
    else base[i] = 1;
  }
  // Someone turned the object over and filmed that side too, so what is missing of it is a gap like any other.
  if (shown > below * FILMED) base.fill(0);
  const onSide = wholeSides();
  for (let round = 0; round < REACH && fresh.size; round++) {
    const found: [number, number[]][] = [];
    for (const c of new Set([...fresh].flatMap(nextTo))) {
      for (const i of members[c]) {
        if (coloured[i] || base[i] || (round >= FADE && onSide[i])) continue;
        const sum = [0, 0, 0];
        let total = 0;
        for (const n of nextTo(c)) {
          for (const j of members[n]) {
            if (!coloured[j]) continue;
            const w = Math.max(0.05, facing[i * 3] * facing[j * 3] + facing[i * 3 + 1] * facing[j * 3 + 1] + facing[i * 3 + 2] * facing[j * 3 + 2]);
            total += w;
            for (let k = 0; k < 3; k++) sum[k] += w * colour[j * 3 + k];
          }
        }
        if (total > 1) found.push([i, sum.map((v) => v / total)]);
      }
    }
    fresh = new Set();
    for (const [i, rgb] of found) {
      colour.set(rgb, i * 3);
      coloured[i] = 1;
      if (onSide[i]) plainness[i] = (round + 1) / (FADE + 1);
      fresh.add(cellOf[i]);
    }
  }
  shade();
  return onSide.reduce((sum, v) => sum + v, 0) / count;

  /** Gives the sides that nobody filmed their plain colour. */
  function shade(): void {
    const sum = [0, 0, 0];
    let total = 0;
    const near = new Set<number>();
    for (let i = 0; i < count; i++) if (!coloured[i]) for (const c of nextTo(cellOf[i])) near.add(c);
    for (const c of near) {
      for (const i of members[c]) {
        if (!coloured[i]) continue;
        total++;
        for (let k = 0; k < 3; k++) sum[k] += colour[i * 3 + k];
      }
    }
    const grey = (sum[0] + sum[1] + sum[2]) / 3;
    const plain = grey ? sum.map((v) => (1 + (v / grey - 1) * TINT) * Math.max(DARKEST, (grey / total) * SHADE)) : UNFILMED;
    for (let i = 0; i < count; i++) {
      const share = coloured[i] ? plainness[i] : 1;
      if (share) for (let k = 0; k < 3; k++) colour[i * 3 + k] += share * (plain[k] - colour[i * 3 + k]);
    }
  }

  /** Which points lie in unfilmed areas too large to be gaps. */
  function wholeSides(): Uint8Array {
    const large = new Uint8Array(count);
    const known = new Uint8Array(members.length);
    for (let start = 0; start < members.length; start++) {
      const area: number[] = [];
      const queue = [start];
      while (queue.length) {
        const c = queue.pop()!;
        if (known[c]) continue;
        const here = members[c].filter((i) => !filmed[i] && !base[i]);
        if (!here.length) continue;
        known[c] = 1;
        for (const i of here) area.push(i);
        queue.push(...nextTo(c));
      }
      if (area.length > count * WHOLE_SIDE) for (const i of area) large[i] = 1;
    }
    return large;
  }
}
