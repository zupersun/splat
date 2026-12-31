// Distinctive points on the object, each placed on its measured shape, and
// which of them look the same in two resting positions of the object.

import type { DepthMap } from '../surface/depth';
import { lookAlikes, type ObjectFeatures } from '../cameras/features';
import { add, cross, degreesApart, dice, length, multiply, normalize, percentile, scale, subtract, transpose, turn, undo, move, type Mat3, type Motion, type Vec3 } from '../vec';

export interface Landmarks {
  /** In the room. */
  at: Vec3[];
  features: ObjectFeatures;
}

export interface Match {
  a: Vec3;
  b: Vec3;
}

/** A motion that many matches agree on: it takes places in position b to position a. */
export interface Agreement extends Motion {
  matches: number;
  /** Found by comparing the print all over the object, and not only in a few spots. */
  printed?: boolean;
}

/** Matches agree on a motion when it takes one this close to the other, in reaches. */
const CLOSE = 0.07;
const MIN_AGREEING = 6;
const TRIES = 20000;

/** A landmark has a place in the room instead. */
const NOWHERE = { n: 0, x: new Float32Array(0), y: new Float32Array(0), scale: new Float32Array(0), angle: new Float32Array(0) };

/** `rays` are the features' directions from the camera, see straightRays. */
export function placeLandmarks({ look, tint, n }: ObjectFeatures, rays: Vec3[], { view, depth, agree }: DepthMap): Landmarks {
  const toRoom = undo(view.camera);
  const { size, camera } = view;
  const out: Landmarks = { at: [], features: { ...NOWHERE, look, tint } };
  const kept: number[] = [];
  for (let i = 0; i < n; i++) {
    const z = depthNear(size, depth, agree, Math.floor(camera.f * rays[i][0] + camera.cx), Math.floor(camera.f * rays[i][1] + camera.cy));
    if (!z) continue;
    out.at.push(move(toRoom, scale(rays[i], z)));
    kept.push(i);
  }
  out.features = pick(out.features, kept);
  return out;
}

function pick({ look, tint }: ObjectFeatures, kept: number[]): ObjectFeatures {
  const some = <T extends Float32Array | Uint8Array>(from: T, to: T, each: number) => {
    kept.forEach((i, j) => to.set(from.subarray(i * each, (i + 1) * each), j * each));
    return to;
  };
  return { ...NOWHERE, n: kept.length, look: some(look, new Uint8Array(kept.length * 128), 128), tint: some(tint, new Float32Array(kept.length * 3), 3) };
}

function depthNear(size: number, depth: Float32Array, agree: Uint8Array, u: number, v: number): number {
  const near: number[] = [];
  for (let b = v - 1; b <= v + 1; b++) {
    for (let a = u - 1; a <= u + 1; a++) if (a >= 0 && b >= 0 && a < size && b < size && depth[b * size + a] && agree[b * size + a]) near.push(depth[b * size + a]);
  }
  return near.length < 3 ? 0 : percentile(near, 0.5);
}

/** Spots that look alike in two positions of the object. */
export function matchLandmarks(first: Landmarks[], second: Landmarks[]): Match[] {
  return first.flatMap((a) => second.flatMap((b) => lookAlikes(a.features, b.features).map((pair) => ({ a: a.at[pair.a], b: b.at[pair.b] }))));
}

/** Motions that many matches agree on, best first, each clearly different from the others. */
export function agreements(matches: Match[], reach: number, want: number): Agreement[] {
  if (matches.length <= 8) return [];
  const random = dice(11);
  const pick = () => matches[Math.floor(random() * matches.length)];
  const close = reach * CLOSE;
  const agreeing = (m: Motion) => matches.filter(({ a, b }) => length(subtract(move(m, b), a)) < close);
  const found: Agreement[] = [];
  for (let i = 0; i < TRIES; i++) {
    const [p, q] = [pick(), pick()];
    if (p === q) continue;
    const [da, db] = [subtract(q.a, p.a), subtract(q.b, p.b)];
    if (Math.abs(length(da) - length(db)) > close || length(da) < reach * 0.25) continue;
    const s = pick();
    const [sa, sb] = [subtract(s.a, p.a), subtract(s.b, p.b)];
    if (Math.abs(length(sa) - length(sb)) > close || Math.abs(length(subtract(s.a, q.a)) - length(subtract(s.b, q.b))) > close) continue;
    if (length(cross(normalize(da), normalize(sa))) < 0.4) continue;
    const R = multiply(frame(da, sa), transpose(frame(db, sb)));
    const middle = (x: Vec3, y: Vec3) => scale(add(x, y), 0.5);
    const motion = { R, t: subtract(middle(p.a, q.a), turn(R, middle(p.b, q.b))) };
    const count = agreeing(motion).length;
    if (count >= MIN_AGREEING) found.push({ ...motion, matches: count });
  }
  found.sort((a, b) => b.matches - a.matches);
  const out: Agreement[] = [];
  for (const start of found) {
    if (out.length >= want) break;
    if (out.some((o) => degreesApart(o.R, start.R) < 20)) continue;
    out.push(start);
  }
  return out;
}

/** Three square directions, from two that are not in line. */
function frame(a: Vec3, b: Vec3): Mat3 {
  const x = normalize(a);
  const z = normalize(cross(x, b));
  return transpose([x, cross(z, x), z].flat());
}
