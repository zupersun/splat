// Pictures that were taken right after one another, while the object lay in some way
// for only a moment. Each was laid on the known object by itself, and then lies a
// degree or two and a few percent of the object's size beside the others. Their
// outlines cut into each other, and a corner of a real cube was torn off that way.
// The room tells how their cameras go together, though, and much more exactly.

import { outlinesAgree, outlinesApart } from './check';
import type { Shot } from '../shot';
import { lineUpOutlines } from './touching';
import { chain, degreesApart, length, move, subtract, undo, type Motion, type Vec3 } from '../vec';

/** A picture as it was laid on the object by itself. */
export interface LaidShot {
  shot: Shot;
  /** Where the room says the camera was, if it does. */
  room?: Motion;
}

/** How a picture says that the object lay in the room. */
const layOf = ({ shot, room }: LaidShot) => chain(undo(room!), shot.camera);

const laysApart = (a: Motion, b: Motion, { centre, reach }: { centre: Vec3; reach: number }) => (degreesApart(a.R, b.R) * Math.PI) / 180 + length(subtract(move(a, centre), move(b, centre))) / reach;

/** All of them with cameras that go together, or null when the object seems to have moved between them. */
export function layTogether(known: Shot[], moment: LaidShot[], middle: { centre: Vec3; reach: number; up: Vec3 }): Shot[] | null {
  if (moment.length < 2 || !moment.every(({ room }) => room)) return null;
  const lay = moment.map(layOf);
  // The one that is closest to the others is taken for all.
  const apart = (a: Motion, b: Motion) => laysApart(a, b, middle);
  const sums = lay.map((a) => lay.reduce((sum, b) => sum + apart(a, b), 0));
  const best = lay[sums.indexOf(Math.min(...sums))];
  const placed = moment.map(({ shot, room }) => ({ ...shot, camera: { ...shot.camera, ...chain(room!, best) } }));
  const { motions } = lineUpOutlines([known, placed], middle);
  const lined = placed.map((shot) => ({ ...shot, camera: { ...shot.camera, ...chain(shot.camera, motions[1]) } }));
  return lined.every((shot) => outlinesAgree(known, [shot], middle)) ? lined : null;
}

/** Laid one by one they are a degree or two and a few percent of its size apart. More than this, as an angle and in reaches together, and it was turned. */
const SAME_LAY = 0.2;

/**
 * Like layTogether, but without a few that do not go with the rest, because a hand still held
 * the object or hid part of it. With all of them laid one by one instead, a side of a real cube
 * came out smeared. Null when fewer than half would be left, or only one, and when they do not
 * say that the object lay the same way: a bottle was turned while only its blank back showed.
 */
export function layMostTogether(known: Shot[], moment: LaidShot[], middle: { centre: Vec3; reach: number; up: Vec3 }): Shot[] | null {
  if (!moment.every(({ room }) => room)) return null;
  const lay = moment.map(layOf);
  if (lay.some((a) => lay.some((b) => laysApart(a, b, middle) > SAME_LAY))) return null;
  for (let left = moment; left.length > 1 && left.length * 2 >= moment.length; ) {
    const together = layTogether(known, left, middle);
    if (together) return together;
    const apart = left.map(({ shot }) => outlinesApart(known, [shot], middle).apart ?? 0);
    const worst = apart.indexOf(Math.max(...apart));
    left = left.filter((_, i) => i !== worst);
  }
  return null;
}
