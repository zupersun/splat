// Pictures that were taken right after one another, while the object lay in some way
// for only a moment. Each was laid on the known object by itself, and then lies a
// degree or two and a few percent of the object's size beside the others. Their
// outlines cut into each other, and a corner of a real cube was torn off that way.
// The room tells how their cameras go together, though, and much more exactly.

import { outlinesAgree } from './check';
import type { Shot } from './shot';
import { lineUpOutlines } from './touching';
import { chain, degreesApart, length, move, subtract, undo, type Motion, type Vec3 } from './vec';

/** A picture as it was laid on the object by itself. */
export interface LaidShot {
  shot: Shot;
  /** Where the room says the camera was, if it does. */
  room?: Motion;
}

/** All of them with cameras that go together, or null when the object seems to have moved between them. */
export function layTogether(known: Shot[], moment: LaidShot[], middle: { centre: Vec3; reach: number; up: Vec3 }): Shot[] | null {
  if (moment.length < 2 || !moment.every(({ room }) => room)) return null;
  // How each says that the object lay in the room. The one that is closest to the others is taken for all.
  const lay = moment.map(({ shot, room }) => chain(undo(room!), shot.camera));
  const apart = (a: Motion, b: Motion) => (degreesApart(a.R, b.R) * Math.PI) / 180 + length(subtract(move(a, middle.centre), move(b, middle.centre))) / middle.reach;
  const sums = lay.map((a) => lay.reduce((sum, b) => sum + apart(a, b), 0));
  const best = lay[sums.indexOf(Math.min(...sums))];
  const placed = moment.map(({ shot, room }) => ({ ...shot, camera: { ...shot.camera, ...chain(room!, best) } }));
  const { motions } = lineUpOutlines([known, placed], middle);
  const lined = placed.map((shot) => ({ ...shot, camera: { ...shot.camera, ...chain(shot.camera, motions[1]) } }));
  return lined.every((shot) => outlinesAgree(known, [shot], middle)) ? lined : null;
}
