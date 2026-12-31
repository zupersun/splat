// The objects of the loading page are shapes that only say how far any place is from their
// surface, and what colour they have there. cover.ts lays the splats on them.

import type { Vector } from '../splats.ts';

export interface Shape {
  /**
   * How much it reflects its surroundings instead of showing its own colour, from 0 to 1. Only 1 is
   * a clear mirror, the rest is satin. It may only change where the colour does.
   */
  metal?: number | ((place: Vector) => number);
  /** For glass: how clear it is, see Splat. Nothing for all else. */
  clear?(place: Vector): number;
  /** Whether that part of the surface can be left out, because something else lies against it. */
  isHidden?(place: Vector): boolean;
  /** How far a place is from the surface, below 0 inside. It has to be about right only near the surface. */
  distance(place: Vector): number;
  /** The colour of the surface there, without light or shadow. `out` points away from it. */
  colour(place: Vector, out: Vector): Vector;
  /** What the colour is multiplied with there. Unlike the colour itself this may change softly. */
  tint?(place: Vector): Vector;
  /** How much of the light that is missing in a shadow there comes back from pale walls around it, from 0 to 1. */
  bounce?(place: Vector): number;
  /** The largest reach of a splat there, if the tint has finer detail than a splat could follow. */
  finest?(place: Vector): number;
  /** How unevenly light may change under one splat, if the usual is too rough: small things on a plain surface cast small shadows. */
  uneven?: number;
}

export const metalAt = ({ metal = 0 }: Shape, place: Vector) => (typeof metal === 'number' ? metal : metal(place));

/** Joins two shapes, with a soft fillet of about this size. */
export function melt(a: number, b: number, size: number): number {
  const near = Math.max(0, size - Math.abs(a - b)) / size;
  return Math.min(a, b) - (near * near * size) / 4;
}

/** Where both of these are inside, with an edge rounded by about this size. */
export const both = (a: number, b: number, size: number) => -melt(-a, -b, size);

/** Goes from 0 to 1 between two values, slowly at both ends. */
export function soft(from: number, to: number, value: number): number {
  const share = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return share * share * (3 - 2 * share);
}

/** Random values, looked up because noise needs eight of them. */
const RANDOM = Float64Array.from({ length: 4096 }, (_, i) => {
  const value = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return value - Math.floor(value);
});
const at = (i: number, j: number, k: number) => RANDOM[(Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ Math.imul(k, 83492791)) & 4095]!;

/** Soft random hills from 0 to 1, about as wide as 1. */
export function noise(x: number, y: number, z: number): number {
  const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const [a, b, c] = [x - i, y - j, z - k];
  const [u, v, w] = [a * a * (3 - 2 * a), b * b * (3 - 2 * b), c * c * (3 - 2 * c)];
  const row = (y: number, z: number) => at(i, y, z) * (1 - u) + at(i + 1, y, z) * u;
  const near = row(j, k) * (1 - v) + (v ? row(j + 1, k) * v : 0);
  if (!w) return near;
  return near * (1 - w) + (row(j, k + 1) * (1 - v) + (v ? row(j + 1, k + 1) * v : 0)) * w;
}

/** Where all of these are inside. Edges between two of them, at right angles, get this radius. */
export function within(sides: number[], radius: number): number {
  let deepest = -Infinity;
  let outside = 0;
  for (const side of sides) {
    const past = side + radius;
    deepest = Math.max(deepest, past);
    if (past > 0) outside += past * past;
  }
  return Math.min(0, deepest) + Math.sqrt(outside) - radius;
}

export function egg(place: Vector, middle: Vector, size: Vector): number {
  const [x, y, z] = [(place[0] - middle[0]) / size[0], (place[1] - middle[1]) / size[1], (place[2] - middle[2]) / size[2]];
  const inner = Math.sqrt(x * x + y * y + z * z);
  const steep = Math.sqrt((x / size[0]) ** 2 + (y / size[1]) ** 2 + (z / size[2]) ** 2);
  return steep ? (inner * (inner - 1)) / steep : -Math.min(...size);
}
