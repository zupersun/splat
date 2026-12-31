// For tests: a box with a different pattern on every side, and pictures of it
// from known places, with depths that are exact instead of measured.

import type { DepthMap } from './surface/depth';
import type { Shot, View } from './shot';
import { cross, dot, multiply, normalize, scale, subtract, transpose, turn, undo, type Mat3, type Motion, type Vec3 } from './vec';

const WIDTH = 540;
const HEIGHT = 960;
const FOCAL = 760;
const COLOURS = [[0.8, 0.2, 0.2], [0.9, 0.6, 0.1], [0.9, 0.9, 0.9], [0.8, 0.8, 0.2], [0.2, 0.3, 0.8], [0.2, 0.7, 0.3]];
const noise = (a: number, b: number, c: number) => (((Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453) % 1) + 1) % 1;

/** Where a camera really was, in the box's own space. The rest of the camera says where it is believed to be, in the room. */
type TrueCamera = Shot['camera'] & { truth: Motion };

export function lookAt(from: Vec3): Motion {
  const ahead = normalize(scale(from, -1));
  const right = normalize(cross(ahead, [0, 1, 0]));
  const R = [...right, ...cross(ahead, right), ...ahead];
  return { R, t: scale(turn(R, from), -1) };
}
export const ring = (count: number, height: number, from = 0, to = 360): Motion[] =>
  Array.from({ length: count }, (_, i) => ((from + ((to - from) * i) / count) * Math.PI) / 180).map((a) => lookAt([3 * Math.sin(a), height, 3 * Math.cos(a)]));

/** What is special about a box. */
export interface Looks {
  /** A square hollow in the front: half its width, and how deep it goes. */
  pocket?: { half: number; deep: number };
  /** The front has no pattern. */
  plain?: boolean;
  /** It has no colours of its own, and shows the room like chrome. */
  mirror?: boolean;
  /** The room it shows is black from the level of the box upwards. */
  darkAbove?: boolean;
  /** Paint under a coat that shows this share of the room. */
  coat?: number;
  /** A corner is cut off, across this direction and so far from the middle. */
  cut?: { way: Vec3; at: number };
}

/** What the camera sees along a ray. */
function hit(half: Vec3, camera: Motion, x: number, y: number, { pocket, plain, cut, darkAbove, coat }: Looks = {}, toRoom?: Mat3): { depth: number; colour: Vec3 } | null {
  const { R, t: from } = undo(camera);
  const way = turn(R, [x, y, 1]);
  let [near, far, axis] = [-Infinity, Infinity, 0];
  for (let k = 0; k < 3; k++) {
    const [a, b] = [(-half[k] - from[k]) / way[k], (half[k] - from[k]) / way[k]].sort((p, q) => p - q);
    if (a > near) [near, axis] = [a, k];
    far = Math.min(far, b);
  }
  let facing = [0, 1, 2].map((k) => (k === axis ? 1 : 0)) as Vec3;
  if (cut) {
    const towards = dot(cut.way, way);
    const there = (cut.at - dot(cut.way, from)) / towards;
    if (towards > 0) far = Math.min(far, there);
    else if (there > near) [near, facing] = [there, normalize(cut.way)];
  }
  if (near > far) return null;
  let at = from.map((v, k) => v + way[k] * near);
  if (pocket && axis === 2 && at[2] > 0 && Math.max(Math.abs(at[0]), Math.abs(at[1])) < pocket.half) {
    // In through the opening, up to the first wall or the bottom.
    const low = [-pocket.half, -pocket.half, half[2] - pocket.deep];
    const high = [pocket.half, pocket.half, Infinity];
    const ends = way.map((w, k) => ((w > 0 ? high[k] : low[k]) - from[k]) / w);
    near = Math.min(...ends);
    axis = ends.indexOf(near);
    at = from.map((v, k) => v + way[k] * near);
  }
  let room: Vec3 | undefined;
  if (toRoom) {
    const back = turn(toRoom, normalize(subtract(way, scale(facing, 2 * dot(way, facing)))));
    const [a, b, c] = back.map((v) => Math.floor(v / 0.12));
    room = darkAbove && back[1] > 0 ? [0.04, 0.04, 0.04] : ([0, 1, 2].map((k) => 0.1 + 0.8 * noise(a + k, b, c)) as Vec3);
    if (!coat) return { depth: near, colour: room };
  }
  const side = axis * 2 + (at[axis] > 0 ? 1 : 0);
  const [u, v] = at.filter((_, k) => k !== axis).map((p) => Math.floor(p / 0.08));
  const paint = scale(COLOURS[side] as Vec3, plain && side === 5 ? 0.7 : 0.45 + 0.55 * noise(u, v, side));
  return { depth: near, colour: room && coat ? (paint.map((v, k) => v * (1 - coat) + room[k] * coat) as Vec3) : paint };
}

/** With `wrong`, the outline is of something beside the box. */
export function shoot(half: Vec3, truth: Motion, believed: Motion, picture: number, { size = 160, wrong = false, ...looks }: Looks & { size?: number; wrong?: boolean } = {}): Shot {
  const corners = Array.from({ length: 8 }, (_, i) => turn(truth.R, half.map((h, k) => ((i >> k) & 1 ? h : -h)) as Vec3).map((v, k) => v + truth.t[k]));
  const us = corners.map(([x, , z]) => (FOCAL * x) / z + WIDTH / 2);
  const vs = corners.map(([, y, z]) => (FOCAL * y) / z + HEIGHT / 2);
  const [left, right, top, bottom] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)];
  const across = Math.max(right - left, bottom - top) * 1.2;
  const [x, y] = [(left + right - across) / 2 + (wrong ? (right - left) * 1.3 : 0), (top + bottom - across) / 2];
  const k = size / across;
  const camera: TrueCamera = { ...believed, truth, f: FOCAL * k, cx: (WIDTH / 2 - x) * k, cy: (HEIGHT / 2 - y) * k };
  const rgba = new Uint8ClampedArray(size * size * 4);
  const toRoom = looks.mirror || looks.coat ? multiply(transpose(believed.R), truth.R) : undefined;
  for (let q = 0; q < size * size; q++) {
    const [u, v] = [(q % size) + 0.5, Math.floor(q / size) + 0.5];
    const seen = hit(half, truth, (u - camera.cx) / camera.f, (v - camera.cy) / camera.f, looks, toRoom);
    const on = wrong ? Math.hypot(u / size - 0.5, v / size - 0.5) < 0.4 : seen;
    rgba.set([...(seen?.colour ?? [0.3, 0.3, 0.3]).map((c) => c * 255), on ? 255 : 0], q * 4);
  }
  const none = new Float32Array();
  return {
    picture, size, stretch: 1, rgba, camera, rays: [],
    box: { left: (left - x) * k, right: (right - x) * k, top: (top - y) * k, bottom: (bottom - y) * k },
    edge: { left: -x * k, top: -y * k, right: (WIDTH - x) * k, bottom: (HEIGHT - y) * k },
    features: { n: 0, x: none, y: none, scale: none, angle: none, look: new Uint8Array(), tint: none },
  };
}

/** Stands in for measureDepths, which needs a graphics chip. */
export function trueDepths(half: Vec3, views: View[], looks: Looks = {}): DepthMap[] {
  return views.map((view) => {
    const { size, outline } = view;
    const k = view.camera as TrueCamera;
    const [depth, clear, agree] = [new Float32Array(size * size), new Float32Array(size * size), new Uint8Array(size * size)];
    for (let q = 0; q < size * size; q++) {
      const seen = outline[q] < 128 ? null : hit(half, k.truth, ((q % size) + 0.5 - k.cx) / k.f, (Math.floor(q / size) + 0.5 - k.cy) / k.f, looks);
      if (!seen) continue;
      depth[q] = seen.depth;
      clear[q] = 1;
      agree[q] = 2;
    }
    return { view, depth, clear, agree };
  });
}
