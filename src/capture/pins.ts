// Keeps the dots on the object where they came on. Where they belong is only
// known roughly, and better with every outline, but a dot that is a little
// beside its place is fine as long as it stays there. So each goes along with
// what the picture shows around it, from one look at the camera to the next.
// Where there is nothing to see it goes along with the others and the shape.

import { solveSystem } from '../shape/vec';
import type { Small } from './spot';

/** How bright a picture is, pixel by pixel, from 0 to 255. */
export interface Grey {
  values: Float32Array;
  width: number;
  height: number;
  /** The same half as large, to find a longer way. */
  half?: Grey;
}

/** A dot in the picture, in pixels. */
export interface Pin {
  x: number;
  y: number;
  /** As in `LitSpot`. */
  facing: number;
  /** How well what is around it can be told apart, from 0 to 1. */
  held?: number;
}

/** How all dots went together, besides what was expected: by so many pixels, and so much larger, about the place that `from` gives. */
export interface Way {
  dx: number;
  dy: number;
  larger: number;
  rolled: number;
  from: { x: number; y: number };
}

export interface Followed {
  pins: Map<number, Pin>;
  way: Way;
  /** Which of the guesses was the best one. */
  guess: number;
}

/** Pixels to each side of a dot that are looked at. */
const REACH = 4;
const ACROSS = 2 * REACH + 1;
const SIZE = ACROSS ** 2;
const ROUNDS = 5;
/** So many dots are enough to tell the way of all. */
const ENOUGH = 40;
/** Two pictures of the same place differ by about this much brightness. */
const NOISE = 2.5;
/** A dot goes its own way by about so many pixels, from one look to the next. */
const OWN_WAY = 1;
/** When what is around a dot looks different by more than this, from 0 to 1, something is in front of it. When that holds for all of them, nobody knows where the object went. */
const LOST = 0.7;
/** So many pixels to each side it is looked for then, in the small picture. */
const ASIDE = [-12, -6, 0, 6, 12];
/** The furthest of these has to look better by this much. Many things look the same a little further on. */
const FAR = 0.15;
/** Dots seen flatter than the first go by the others alone, since what is behind the object shows next to them. From the second on they count in full. */
const FLAT = 0.2;
const STRAIGHT = 0.5;
/** All the same, they tell where the edge of the object is, which on something plain is all there is to see. */
const EDGE = 0.25;

export function greyOf({ data, width, height }: Small): Grey {
  const values = new Float32Array(width * height);
  for (let i = 0, k = 0; i < values.length; i++, k += 4) values[i] = (data[k] + 2 * data[k + 1] + data[k + 2]) / 4;
  return { values, width, height, half: halved({ values, width, height }) };
}

function halved({ values, width, height }: Grey): Grey {
  const [w, h] = [width >> 1, height >> 1];
  const half = new Float32Array(w * h);
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0, k = 2 * y * width; x < w; x++, i++, k += 2) half[i] = (values[k] + values[k + 1] + values[k + width] + values[k + width + 1]) / 4;
  }
  return { values: half, width: w, height: h };
}

/**
 * Where the dots are in the picture `after`. `from` is where they were in the
 * one `before`. Each of the `guesses` says where they might be now. All by the
 * number of the dot. Undefined when they are not to be found.
 */
export function follow(before: Grey, after: Grey, from: Map<number, Pin>, guesses: Map<number, Pin>[]): Followed | undefined {
  const ids = [...from.keys()].filter((id) => guesses.every((places) => places.has(id)));
  if (!ids.length) return undefined;
  const some = ids.filter((_, i) => i % Math.ceil(ids.length / ENOUGH) === 0);
  const coarse = some.map((id) => patchOf(before.half!, halfway(from.get(id)!)));
  const half = after.half!;
  /** From 0 to 1, how little the picture looks like before when the dots are there. */
  const unlikeAt = (places: Map<number, Pin>, dx = 0, dy = 0) => some.reduce((sum, id, i) => {
    const { x, y } = halfway(places.get(id)!);
    return sum + unlikeness(coarse[i], compare(coarse[i], half, { x: x + dx, y: y + dy }));
  }, 0) / some.length;
  let guess = 0;
  let aside = { x: 0, y: 0 };
  let least = Infinity;
  guesses.forEach((places, k) => {
    const unlike = unlikeAt(places);
    if (unlike < least) [guess, least] = [k, unlike];
  });
  if (least > LOST) {
    // A quick move. It is not far.
    for (const dy of ASIDE) for (const dx of ASIDE) {
      const unlike = unlikeAt(guesses[guess], dx, dy) + (FAR * Math.hypot(dx, dy)) / ASIDE[4];
      if (unlike < least) [aside, least] = [{ x: 2 * dx, y: 2 * dy }, unlike];
    }
  }
  const places = guesses[guess];
  const middle = { x: 0, y: 0 };
  for (const id of some) {
    middle.x += places.get(id)!.x / some.length;
    middle.y += places.get(id)!.y / some.length;
  }
  const way: Way = { dx: aside.x, dy: aside.y, larger: 0, rolled: 0, from: middle };
  let unlike = 0;
  // First with the small pictures, then more exactly.
  for (const isHalf of [true, false]) {
    const patches = isHalf ? coarse : some.map((id) => patchOf(before, from.get(id)!));
    const [picture, size] = isHalf ? [after.half!, 2] : [after, 1];
    for (let round = 0; round < ROUNDS; round++) {
      const [A, b] = [new Float64Array(16), new Float64Array(4)];
      unlike = 0;
      some.forEach((id, i) => {
        const patch = patches[i];
        const seen = patch && compare(patch, picture, isHalf ? halfway(goneBy(way, places.get(id)!)) : goneBy(way, places.get(id)!));
        unlike += unlikeness(patch, seen) / some.length;
        if (!seen) return;
        const weight = Math.max(EDGE, patch.weight) / (1 + (seen.unlike / (2 * NOISE)) ** 2);
        const [p, q] = [(places.get(id)!.x - middle.x) / size, (places.get(id)!.y - middle.y) / size];
        const rows = [[1 / size, 0], [0, 1 / size], [p, q], [-q, p]];
        rows.forEach(([c, d], k) => {
          b[k] -= weight * (c * seen.x + d * seen.y);
          rows.forEach(([e, f], l) => { A[k * 4 + l] += weight * (c * (e * patch.xx + f * patch.xy) + d * (e * patch.xy + f * patch.yy)); });
        });
      });
      // Where there is little to see, what was expected holds.
      [1, 1, SIZE, SIZE].forEach((size, k) => {
        const hold = SIZE * (NOISE / (4 * OWN_WAY)) ** 2 * size;
        A[k * 5] += hold;
        b[k] -= hold * [way.dx - aside.x, way.dy - aside.y, way.larger, way.rolled][k];
      });
      const [dx, dy, larger, rolled] = solveSystem(A, b);
      if (![dx, dy, larger, rolled].every(Number.isFinite)) return undefined;
      way.dx += dx;
      way.dy += dy;
      way.larger += larger;
      way.rolled += rolled;
      if (Math.hypot(dx, dy) < 0.02) break;
    }
  }
  if (unlike > LOST) return undefined;
  return { pins: new Map(ids.map((id) => [id, settle(patchOf(before, from.get(id)!), after, places.get(id)!, goneBy(way, places.get(id)!))])), way, guess };
}

/** The same place in the picture that is half as large. */
const halfway = <P extends { x: number; y: number }>(place: P): P => ({ ...place, x: place.x / 2 - 0.25, y: place.y / 2 - 0.25 });

/** Measured by how much there is to see there. Of something plain nobody can tell. */
const unlikeness = (patch: Patch | undefined, seen: { unlike: number } | undefined) => (patch && seen ? Math.min(1, seen.unlike / (patch.contrast + NOISE)) : 1);

/** Where a place goes when all go this way. */
export function goneBy({ dx, dy, larger, rolled, from }: Way, { x, y }: { x: number; y: number }): { x: number; y: number } {
  const [a, b] = [x - from.x, y - from.y];
  return { x: x + dx + larger * a - rolled * b, y: y + dy + larger * b + rolled * a };
}

/** A dot follows what is around it, but not far from where the others are going. */
function settle(patch: Patch | undefined, after: Grey, { facing }: Pin, start: { x: number; y: number }): Pin {
  const alone = { ...start, facing, held: 0 };
  if (!patch?.weight) return alone;
  const hold = (SIZE * (NOISE / OWN_WAY) ** 2) / patch.weight;
  const [xx, yy] = [patch.xx + hold, patch.yy + hold];
  const all = xx * yy - patch.xy ** 2;
  let { x, y } = start;
  let unlike = 1;
  for (let round = 0; round < ROUNDS; round++) {
    const seen = compare(patch, after, { x, y });
    if (!seen) return alone;
    unlike = unlikeness(patch, seen);
    const [p, q] = [-seen.x - hold * (x - start.x), -seen.y - hold * (y - start.y)];
    const [dx, dy] = [(yy * p - patch.xy * q) / all, (xx * q - patch.xy * p) / all];
    x += dx;
    y += dy;
    if (Math.hypot(dx, dy) < 0.02) break;
  }
  if (unlike > LOST || Math.hypot(x - start.x, y - start.y) > REACH) return alone;
  // In the direction in which there is least to see.
  const slope = (patch.xx + patch.yy) / 2 - Math.hypot((patch.xx - patch.yy) / 2, patch.xy);
  return { x, y, facing, held: slope / (slope + hold) };
}

/** What a dot has around it in the picture before: brightness and slopes, without their means. */
interface Patch {
  values: Float32Array;
  across: Float32Array;
  down: Float32Array;
  xx: number;
  xy: number;
  yy: number;
  weight: number;
  /** How far the brightness is from its mean, usually. */
  contrast: number;
}

function patchOf(picture: Grey, { x, y, facing }: Pin): Patch | undefined {
  if (!fits(picture, x, y, REACH + 1)) return undefined;
  const [values, across, down] = [new Float32Array(SIZE), new Float32Array(SIZE), new Float32Array(SIZE)];
  const patch: Patch = { values, across, down, xx: 0, xy: 0, yy: 0, weight: Math.max(0, Math.min(1, (facing - FLAT) / (STRAIGHT - FLAT))), contrast: 0 };
  let [value, right, below] = [0, 0, 0];
  for (let j = -REACH, i = 0; j <= REACH; j++) {
    for (let k = -REACH; k <= REACH; k++, i++) {
      const [u, v] = [x + k, y + j];
      value += values[i] = brightness(picture, u, v);
      right += across[i] = (brightness(picture, u + 1, v) - brightness(picture, u - 1, v)) / 2;
      below += down[i] = (brightness(picture, u, v + 1) - brightness(picture, u, v - 1)) / 2;
    }
  }
  for (let i = 0; i < SIZE; i++) {
    values[i] -= value / SIZE;
    across[i] -= right / SIZE;
    down[i] -= below / SIZE;
    patch.xx += across[i] ** 2;
    patch.xy += across[i] * down[i];
    patch.yy += down[i] ** 2;
    patch.contrast += values[i] ** 2 / SIZE;
  }
  patch.contrast = Math.sqrt(patch.contrast);
  return patch;
}

/** How a place in the picture differs from the patch, along its slopes, and by how much brightness. */
function compare(patch: Patch | undefined, picture: Grey, { x, y }: { x: number; y: number }): { x: number; y: number; unlike: number } | undefined {
  if (!patch || !fits(picture, x, y, REACH)) return undefined;
  const { values, across, down } = patch;
  let [alongX, alongY, sum, squares] = [0, 0, 0, 0];
  for (let j = -REACH, i = 0; j <= REACH; j++) {
    for (let k = -REACH; k <= REACH; k++, i++) {
      const off = brightness(picture, x + k, y + j) - values[i];
      alongX += off * across[i];
      alongY += off * down[i];
      sum += off;
      squares += off * off;
    }
  }
  return { x: alongX, y: alongY, unlike: Math.sqrt(Math.max(0, squares / SIZE - (sum / SIZE) ** 2)) };
}

const fits = ({ width, height }: Grey, x: number, y: number, room: number) => x >= room && y >= room && x < width - 1 - room && y < height - 1 - room;

function brightness({ values, width }: Grey, x: number, y: number): number {
  const [left, top] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [x - left, y - top];
  const i = top * width + left;
  return (1 - v) * ((1 - u) * values[i] + u * values[i + 1]) + v * ((1 - u) * values[i + width] + u * values[i + width + 1]);
}
