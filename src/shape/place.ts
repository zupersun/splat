// Where the object is in the room, how big it is, and what it stands on.

import { positionOf, add, cross, dice, dot, length, levelAxes, move, nearestTo, normalize, percentile, scale, STILL, subtract, transpose, turn, type Motion, type Vec3 } from './vec';
import type { Shot } from './shot';

export interface Place {
  centre: Vec3;
  /** The object fits in a cube that reaches this far from the centre to each side. */
  reach: number;
  up: Vec3;
  /** The surface it stands on: points with `dot(up, X) = floor`. Null when none was found. */
  floor: number | null;
}

/** Room for a corner that sticks out further than the outlines suggest. */
const ROOM = 1.25;
/** Points this close to a plane, in reaches, lie on it. */
const FLAT = 0.03;
/** Fewer points than this do not make a table. */
const MIN_TABLE = 30;
const TRIES = 1500;
/** A point within the outline in more than this share of the pictures is the object's own. Less than all, because outlines are not always right. */
const ON_OBJECT = 0.7;

/** From 0 to 1, how much the pictures must agree on where up is. A sensor that means something else says something else from every side. */
const AGREED = 0.9;

/** `points` are the places in the room that the cameras were found from. */
export function placeOf(shots: Shot[], points: Vec3[]): Place {
  const centre = middle(shots);
  const sizes = shots.map(({ camera, box }) => {
    const depth = turn(camera.R, centre)[2] + camera.t[2];
    return (Math.hypot(box.right - box.left, box.bottom - box.top) / 2 / camera.f) * depth;
  });
  const reach = percentile(sizes, 0.8) * ROOM;
  return { centre, reach, ...findTable(points.filter((X) => !isOnObject(X, shots)), centre, reach, roughlyUp(shots)) };
}

/**
 * Up, and some level direction that is the same for all, as each picture sees them. `ups` are what the phone felt.
 * A picture without gets what the others say, and all get it from the `table` when the phone may not feel anything.
 */
export function levelIn(cameras: Map<number, Motion>, ups: (Vec3 | undefined)[], table: () => Vec3 | undefined): (picture: number) => Pick<Shot, 'up' | 'across'> {
  const felt = [...cameras].flatMap(([picture, { R }]) => (ups[picture] ? [turn(transpose(R), ups[picture])] : []));
  const up = felt.length ? normalize(felt.reduce(add)) : table();
  if (!up) return () => ({});
  const [across] = levelAxes(up);
  return (picture) => {
    const { R } = cameras.get(picture) ?? STILL;
    return { up: ups[picture] ?? turn(R, up), across: turn(R, across) };
  };
}

/** Degrees that the camera went around the object, seen from above. What lies on the far side of the largest gap was not filmed. */
export function goneAround(shots: Shot[], points: Vec3[]): number {
  const { centre, up } = placeOf(shots, points);
  const front = normalize(cross(up, Math.abs(up[0]) < 0.7 ? [1, 0, 0] : [0, 1, 0]));
  const side = cross(up, front);
  const ways = shots.map(({ camera }) => subtract(positionOf(camera), centre)).map((way) => (Math.atan2(dot(way, side), dot(way, front)) * 180) / Math.PI).sort((a, b) => a - b);
  const gaps = ways.map((way, i) => (ways[i + 1] ?? ways[0] + 360) - way);
  return 360 - Math.max(...gaps);
}

/** Up by the motion sensor, however the phone was held. Without one, up is where most pictures have their upper edge. */
function roughlyUp(shots: Shot[]): Vec3 {
  const inRoom = (up: (shot: Shot) => Vec3, some: Shot[]) => scale(some.reduce<Vec3>((sum, shot) => add(sum, turn(transpose(shot.camera.R), up(shot))), [0, 0, 0]), 1 / some.length);
  const felt = shots.filter(({ up }) => up);
  const up = felt.length * 2 > shots.length ? inRoom((shot) => shot.up!, felt) : null;
  return normalize(up && length(up) >= AGREED ? up : inRoom(() => [0, -1, 0], shots));
}

/**
 * The points may include the object's own, and its sides are flat too. Those
 * lie within the outline in every picture. So does what is right under the
 * object, but there is table enough around it.
 */
function isOnObject(X: Vec3, shots: Shot[]): boolean {
  let [within, seen] = [0, 0];
  for (const { camera, size, rgba, edge } of shots) {
    const [x, y, z] = move(camera, X);
    const [u, v] = [(camera.f * x) / z + camera.cx, (camera.f * y) / z + camera.cy];
    if (z <= 0 || u < edge.left || v < edge.top || u >= edge.right || v >= edge.bottom) continue;
    seen++;
    if (u >= 0 && v >= 0 && u < size && v < size && rgba[(Math.floor(v) * size + Math.floor(u)) * 4 + 3] >= 128) within++;
  }
  return within > seen * ON_OBJECT;
}

/** The point closest to the lines from every camera through the middle of the outline. */
const middle = (shots: Shot[]): Vec3 =>
  nearestTo(
    shots.map(({ camera }) => positionOf(camera)),
    shots.map(({ camera, box }) => normalize(turn(transpose(camera.R), [((box.left + box.right) / 2 - camera.cx) / camera.f, ((box.top + box.bottom) / 2 - camera.cy) / camera.f, 1]))),
  );

/** The roughly level plane under the object with the most points on it. */
function findTable(points: Vec3[], centre: Vec3, reach: number, lean: Vec3): Pick<Place, 'up' | 'floor'> {
  const near = points.filter((X) => length(subtract(X, centre)) < reach * 5);
  const random = dice(1);
  const pick = () => near[Math.floor(random() * near.length)];
  let best = { count: 0, up: lean, floor: 0 };
  for (let i = 0; i < TRIES && near.length >= MIN_TABLE; i++) {
    const [a, b, c] = [pick(), pick(), pick()];
    let up = normalize(cross(subtract(b, a), subtract(c, a)));
    if (length(up) < 0.5) continue;
    if (dot(up, lean) < 0) up = scale(up, -1);
    const floor = dot(up, a);
    if (dot(up, lean) < 0.6 || dot(up, centre) < floor) continue;
    let count = 0;
    for (const X of near) if (Math.abs(dot(up, X) - floor) < reach * FLAT) count++;
    if (count > best.count) best = { count, up, floor };
  }
  return best.count >= MIN_TABLE ? { up: best.up, floor: best.floor } : { up: lean, floor: null };
}
