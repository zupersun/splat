// Lays flat, solid splats on the surface like overlapping roof tiles, and a
// thicker layer just under them so the far side cannot shine through.

import type { Layer } from './refine';
import type { Splats } from '../spz';
import { isInside, type Solid } from '../surface/surface';
import { cross, levelAxes, turn, type Mat3, type Vec3 } from '../vec';

/** Sizes are in steps, the distance between neighbouring points. */
const WIDE = 0.5;
const THIN = 0.2;
const SOLID = 0.99;
/**
 * The same for a tile that lies face down. The file keeps three of the four numbers of a turn, and
 * the last one follows from them. For anything that faces away from the z axis that is off by up
 * to 10 degrees, which shows in reflections. A flat tile looks the same from both sides, so half
 * of them are turned over, and this says which. The viewer always lights the side it sees.
 */
export const FACE_DOWN = 0.985;
/** How deep the under-layer may lie. As deep as the object is thick there, so thin parts stay thin. */
const DEPTHS = [1, 1.6, 2.4, 3.2];
/** One unit in the file is this fraction of the object's reach. */
const REACH_IN_FILE = 0.8;

export interface Placed {
  splats: Splats;
  /** From the room to the file: turn, then scale, then slide. */
  toFile: { turn: Mat3; scale: number; slide: Vec3 };
}

export function layTiles(top: Layer, under: Layer, solid: Solid, step: number, up: Vec3, reach: number): Placed {
  const upright = turnToY(up);
  const scale = 1 / (reach * REACH_IN_FILE);
  const middle = [0, 1, 2].map((k) => {
    const all = Float32Array.from({ length: top.points.count }, (_, i) => top.points.at[i * 3 + k]).sort();
    return (all[Math.floor(0.01 * (all.length - 1))] + all[Math.floor(0.99 * (all.length - 1))]) / 2;
  }) as Vec3;
  const slide = turn(upright, middle).map((v) => -v * scale) as Vec3;

  const count = top.points.count + under.points.count;
  const splats: Splats = {
    count,
    centre: new Float32Array(count * 3),
    size: new Float32Array(count * 3),
    turn: new Float32Array(count * 4),
    colour: new Float32Array(count * 3),
    opacity: new Float32Array(count),
  };
  const [r0, r1, r2, r3, r4, r5, r6, r7, r8] = upright;
  // Runs for every splat, so it makes no lists.
  const put = ({ points, colour }: Layer, to: number, i: number, sink: number, wide: number, thin: number, opacity: number) => {
    const fx = points.facing[i * 3];
    const fy = points.facing[i * 3 + 1];
    const fz = points.facing[i * 3 + 2];
    const x = points.at[i * 3] - fx * sink;
    const y = points.at[i * 3 + 1] - fy * sink;
    const z = points.at[i * 3 + 2] - fz * sink;
    splats.centre[to * 3] = (r0 * x + r1 * y + r2 * z) * scale + slide[0];
    splats.centre[to * 3 + 1] = (r3 * x + r4 * y + r5 * z) * scale + slide[1];
    splats.centre[to * 3 + 2] = (r6 * x + r7 * y + r8 * z) * scale + slide[2];
    splats.size[to * 3] = splats.size[to * 3 + 1] = wide * scale;
    splats.size[to * 3 + 2] = thin * scale;
    const ahead = r6 * fx + r7 * fy + r8 * fz;
    const over = ahead < 0 ? -1 : 1;
    faceAlong((r0 * fx + r1 * fy + r2 * fz) * over, (r3 * fx + r4 * fy + r5 * fz) * over, ahead * over, splats.turn, to * 4);
    for (let k = 0; k < 3; k++) splats.colour[to * 3 + k] = colour[i * 3 + k];
    splats.opacity[to] = over < 0 && opacity === SOLID ? FACE_DOWN : opacity;
  };
  for (let i = 0; i < top.points.count; i++) put(top, i, i, 0, step * top.size[i] * WIDE, step * top.size[i] * THIN, SOLID);
  const { at, facing } = under.points;
  for (let i = 0; i < under.points.count; i++) {
    const own = step * under.size[i];
    let depth = 0;
    for (const d of DEPTHS) {
      const sink = own * (d + 1.5);
      if (!isInside(solid, at[i * 3] - facing[i * 3] * sink, at[i * 3 + 1] - facing[i * 3 + 1] * sink, at[i * 3 + 2] - facing[i * 3 + 2] * sink)) break;
      depth = d;
    }
    depth ||= 0.6;
    put(under, top.points.count + i, i, own * depth, own * Math.max(0.8, Math.min(1.6, depth * 0.6)), own * Math.max(0.12, depth * 0.18), 1);
  }
  return { splats, toFile: { turn: upright, scale, slide } };
}

/** The turn that takes `up` to the y axis. */
export function turnToY(up: Vec3): Mat3 {
  const [a] = levelAxes(up);
  // Any turn about the vertical will do, so take the one square to the solver's own axes.
  return [a, up, cross(a, up)].flat();
}

/** Writes the shortest turn that takes the z axis to a direction, as x, y, z, w. `z` is never below 0. */
function faceAlong(x: number, y: number, z: number, out: Float32Array, to: number): void {
  const w = 1 + z;
  const n = Math.hypot(x, y, w);
  out[to] = -y / n;
  out[to + 1] = x / n;
  out[to + 2] = 0;
  out[to + 3] = w / n;
}
