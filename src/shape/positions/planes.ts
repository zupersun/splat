// What the outlines alone say about how pictures go together. A plane through
// two cameras that just touches the object must touch its outline in both of
// their pictures.

import type { Middle } from '../joining/fit';
import type { Outline, Shot } from '../shot';
import { add, chain, cross, dot, length, nearestTo, normalize, percentile, positionOf, scale, subtract, transpose, turn, type Motion, type Vec3 } from '../vec';

/** Radians. When the line between two cameras runs through or close by the object, there is no plane that touches it. */
const WIDEST = 1.3;
/** Pixels. An outline this close to the end of the picture may be cut off. */
const CUT_OFF = 3;
/**
 * Where the picture cuts the object off, its outline is rounded over up to so much of the picture's width, and the
 * outermost corner there is not one of the object. On a chrome case it was up to 12 of 270 pixels from the edge.
 * Only for telling whether the object was turned: with it, positions of a white case were lined up a little otherwise,
 * and the gap below its lid was filled.
 */
const ROUNDED = 0.05;
/** Outline values above this are on the object. Exactly this much means unknown, see shot.ts. */
const HALF = 128;
/** Reaches are counted with this much room around the object, see place.ts. */
const ROOM = 1.25;

/** The outermost corners of an outline, as directions with z = 1. The planes only ever touch those. */
export interface Hull {
  rays: Vec3[];
  cutOff: boolean[];
}
export interface Eye extends Hull {
  from: Vec3;
}

export function eyeOf(camera: Motion, motion: Motion, { rays, cutOff }: Hull): Eye {
  const moved = chain(camera, motion);
  const back = transpose(moved.R);
  return { from: positionOf(moved), rays: rays.map((ray) => turn(back, ray)), cutOff };
}

/** The planes through two cameras that touch the object, one on either side of it. */
export interface Touching {
  /** How far apart the two pictures put each, in reaches. Null where one of them is cut off there. */
  off: [number | null, number | null];
  /** The corners that they touch, of the one outline and of the other. A camera that moves very little is still judged by those. */
  corners: [[number, number], [number, number]];
}

/** Null when the line between the two cameras runs through the object, or close by. */
export function touching(p: Eye, q: Eye, { centre, reach }: Middle): Touching | null {
  if (!p.rays.length || !q.rays.length) return null;
  const line = normalize(subtract(q.from, p.from));
  const ahead = subtract(centre, p.from);
  const across = subtract(ahead, scale(line, dot(ahead, line)));
  const far = length(across);
  const e1 = scale(across, 1 / (far || 1));
  const e2 = cross(line, e1);
  /** The planes through the line are told apart by their angle. An outline covers a range of them. */
  const range = ({ rays, cutOff }: Eye) => {
    let [low, high, lowest, highest] = [Infinity, -Infinity, 0, 0];
    for (let i = 0; i < rays.length; i++) {
      const angle = Math.atan2(dot(rays[i], e2), dot(rays[i], e1));
      if (angle < low) [low, lowest] = [angle, i];
      if (angle > high) [high, highest] = [angle, i];
    }
    return { low, high, lowest, highest, lowCut: cutOff[lowest], highCut: cutOff[highest] };
  };
  const [a, b] = [range(p), range(q)];
  if (Math.max(a.high, b.high, -a.low, -b.low) > WIDEST) return null;
  return {
    off: [a.lowCut || b.lowCut ? null : ((a.low - b.low) * far) / reach, a.highCut || b.highCut ? null : ((a.high - b.high) * far) / reach],
    corners: [[a.lowest, a.highest], [b.lowest, b.highest]],
  };
}

/** For the plane on either side of the object, how far apart the two pictures put it, in reaches. */
export const planesOff = (p: Eye, q: Eye, middle: Middle): Touching['off'] | null => touching(p, q, middle)?.off ?? null;

/** Degrees between two cameras. From nearly the same place, an object that was turned may well have the same outline. */
const NEAR_BY = 10;
/** Fewer planes than this may agree by chance. */
const ENOUGH = 8;

/**
 * How far apart two groups of pictures put the planes that touch the object, in
 * reaches: three of four are closer. Null when they cannot tell. In 34 test positions
 * and three real scans, pictures of an object that lay still, or was put together
 * rightly, had 0.001 to 0.014. Put together wrongly, 0.023 to 0.3.
 */
export function planesApart(a: Eye[], b: Eye[], middle: Middle): number | null {
  const ways = [a, b].map((eyes) => waysTo(eyes, middle));
  const off: number[] = [];
  a.forEach((p, i) => {
    for (let k = a === b ? i + 1 : 0; k < b.length; k++) if (!isNear(ways[0][i], ways[1][k])) off.push(...sizesOf(planesOff(p, b[k], middle)));
  });
  return off.length < ENOUGH ? null : percentile(off, 0.75);
}

/** The same for every two of these pictures. None for two from nearly the same place. */
export function planesBetween(eyes: Eye[], middle: Middle): number[][][] {
  const ways = waysTo(eyes, middle);
  const off: number[][][] = eyes.map(() => eyes.map(() => []));
  eyes.forEach((p, i) => {
    for (let k = i + 1; k < eyes.length; k++) if (!isNear(ways[i], ways[k])) off[i][k] = off[k][i] = sizesOf(planesOff(p, eyes[k], middle));
  });
  return off;
}

const waysTo = (eyes: Eye[], { centre }: Middle) => eyes.map(({ from }) => normalize(subtract(from, centre)));
const isNear = (a: Vec3, b: Vec3) => dot(a, b) > Math.cos((NEAR_BY * Math.PI) / 180);
const sizesOf = (off: ReturnType<typeof planesOff>) => (off ?? []).flatMap((v) => (v === null ? [] : [Math.abs(v)]));

/** Roughly where the object is, and how large, from what each picture shows of it. */
export function middleOf(eyes: Eye[]): Middle {
  const ways = eyes.map(({ rays }) => normalize(rays.reduce<Vec3>((sum, ray) => add(sum, normalize(ray)), [0, 0, 0])));
  const centre = nearestTo(eyes.map(({ from }) => from), ways);
  const sizes = eyes.map(({ from, rays }, i) => length(subtract(centre, from)) * Math.max(...rays.map((ray) => length(cross(normalize(ray), ways[i])))));
  return { centre, reach: percentile(sizes, 0.5) * ROOM, up: [0, 1, 0] };
}

/** Finding an outline takes far longer than comparing it, and the same pictures are compared many times. */
const known = new WeakMap<Uint8ClampedArray, Hull>();

/** The camera of a picture may be moved afterwards, but its lens stays. */
export function hullOf(shot: Shot): Hull {
  const hull = known.get(shot.rgba) ?? readHull(shot);
  known.set(shot.rgba, hull);
  return hull;
}

function readHull({ rgba, size, camera, edge }: Shot): Hull {
  const hull = outermost(edgeOf((x, y) => rgba[(y * size + x) * 4 + 3], size, size));
  return {
    rays: hull.map(([u, v]) => [(u - camera.cx) / camera.f, (v - camera.cy) / camera.f, 1]),
    cutOff: hull.map(([u, v]) => u < edge.left + CUT_OFF || v < edge.top + CUT_OFF || u > edge.right - CUT_OFF || v > edge.bottom - CUT_OFF),
  };
}

interface Corners {
  n: number;
  x: Float32Array;
  y: Float32Array;
  cutOff: boolean[];
}
/** The same outlines are looked at again whenever cameras have moved. */
const cornersKnown = new WeakMap<Outline, { wide: number; corners: Corners }>();

/** The outermost corners of the outline in a whole picture `wide` pixels wide, and which of them may be cut off. */
export function cornersOf(outline: Outline, wide: number): Corners {
  const before = cornersKnown.get(outline);
  if (before?.wide === wide) return before.corners;
  const { mask, width, height } = outline;
  const hull = outermost(edgeOf((x, y) => mask[y * width + x], width, height));
  const [x, y] = [0, 1].map((k) => Float32Array.from(hull, (point) => (point[k] * wide) / width));
  const corners = { n: hull.length, x, y, cutOff: cutFrom(hull, width, height) };
  cornersKnown.set(outline, { wide, corners });
  return corners;
}

/** Which corners may be cut off: those at the picture's edge, and those near an edge that the outline touches. */
function cutFrom(hull: [number, number][], width: number, height: number): boolean[] {
  const inside = hull.map(([u, v]) => [u, v, width - u, height - v]);
  const touched = [0, 1, 2, 3].map((side) => inside.some((far) => far[side] < 1));
  return inside.map((far) => far.some((d, side) => touched[side] && d < Math.max(1, ROUNDED * width)));
}

/** Where the outline starts and ends in every row and column. */
function edgeOf(inside: (x: number, y: number) => number, width: number, height: number): [number, number][] {
  const value = (x: number, y: number) => (x < 0 || y < 0 || x >= width || y >= height ? 0 : inside(x, y));
  const points: [number, number][] = [];
  /** The first pixel on the object along a row or column, and exactly where between it and the one before the edge runs. */
  const enter = (at: (i: number) => number, end: number) => {
    for (let i = 0; i < end; i++) {
      const [before, on] = [at(i - 1), at(i)];
      if (on > HALF) return i - 0.5 + (HALF + 0.5 - before) / (on - before);
    }
    return null;
  };
  for (let row = 0; row < height; row++) {
    const left = enter((i) => value(i, row), width);
    if (left !== null) points.push([left, row + 0.5], [width - enter((i) => value(width - 1 - i, row), width)!, row + 0.5]);
  }
  for (let column = 0; column < width; column++) {
    const top = enter((i) => value(column, i), height);
    if (top !== null) points.push([column + 0.5, top], [column + 0.5, height - enter((i) => value(column, height - 1 - i), height)!]);
  }
  return points;
}

/** The convex hull, by Andrew's method. */
function outermost(points: [number, number][]): [number, number][] {
  const sorted = points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: [number, number][]) => {
    const kept: [number, number][] = [];
    for (const p of list) {
      for (let last = kept.length; last > 1; last = kept.length) {
        const [a, b] = [kept[last - 2], kept[last - 1]];
        if ((b[0] - a[0]) * (p[1] - a[1]) > (b[1] - a[1]) * (p[0] - a[0])) break;
        kept.pop();
      }
      kept.push(p);
    }
    return kept.slice(0, -1);
  };
  return [...half(sorted), ...half([...sorted].reverse())];
}
