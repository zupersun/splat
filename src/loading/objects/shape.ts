// The objects of the loading page are shapes that only say how far any place is from their
// surface, and what colour they have there. cover.ts lays the splats on them.

import type { Vector } from '../splats.ts';

export interface Shape {
  /** How much it reflects its surroundings instead of showing its own colour, from 0 to 1. */
  metal?: number;
  /** How far a place is from the surface, below 0 inside. It has to be about right only near the surface. */
  distance(place: Vector): number;
  /** The colour of the surface there, without light or shadow. `out` points away from it. */
  colour(place: Vector, out: Vector): Vector;
}

/** Joins two shapes, with a soft fillet of about this size. */
export function melt(a: number, b: number, size: number): number {
  const near = Math.max(0, size - Math.abs(a - b)) / size;
  return Math.min(a, b) - (near * near * size) / 4;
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
