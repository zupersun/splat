// Whether what shows on an object is on it, or is the room that it mirrors.

import type { DepthMap } from './depth';
import { spread } from '../joining/fit';
import type { Points } from './surface';
import { add, dot, levelAxes, move, normalize, positionOf, scale, subtract, type Vec3 } from '../vec';

/** Degrees between two looks at the same place, after which a reflection has moved away from it. Further apart, few places show in both. */
const SLID = 30;
const FAR = 60;
/** Places and pictures that are enough to tell, and how many places two pictures must share, and all of them together. */
const PLACES = 600;
const TOLD_BY = 28;
const IN_BOTH = 15;
const ENOUGH = 300;
/** The size of a place, in reaches to each side. Smaller ones miss each other where the surface is measured a little wrong, as at the edges of a cube. */
const PLACE = 0.12;
/** Differences in colour, as logarithms, that light and shine make on anything. On something white there are hardly any others. */
const USUAL = 0.2;
/**
 * The share of the differences between places that is gone from another
 * direction. It was 0.62 to 0.68 in three scans of two chrome cases, and at most
 * 0.28 in twelve others: two cubes, two white cases, a carton, a car key, six of
 * bottles, and a glass jar.
 */
const ITS_OWN = 0.35;
const THE_ROOMS = 0.5;
/**
 * From here on it may be a mirror after all. Under a dark ceiling the top of one is black from everywhere, like paint:
 * a chrome case had 0.36 to 0.39 there. What the places mirror decides then.
 */
const IN_DOUBT = 0.3;
/**
 * How much a place changes from another direction, as a share of how much two places differ that would show the same part
 * of the room there. It was 0.40 to 0.99 in nine measurements of chrome, at most 0.15 on two cubes, and below 0 on white
 * cases, which hardly change at all. A glossy car key had 0.46, so this alone does not decide.
 */
const LIKE_A_MIRROR = 0.35;
/** Two places show the same part of the room when their directions there are this close, in degrees. They have to face this far apart, or it would also be the same paint. */
const SAME_PART = 10;
const OTHER_FACING = 20;
/** Every so many places and partners are looked at, which is plenty. */
const EVERY_PLACE = 4;
const EVERY_PARTNER = 5;
/** Below this, colours say so little that nothing may be decided by them. */
export const MIRROR = 0.5;
/** How flat a place may be seen, as a cosine, and how far a picture's depth may be from it, in reaches. */
const SQUARE = 0.35;
const DEPTH_SLACK = 0.05;
/** Added to a colour before taking logarithms, so that dark spots do not count for too much. */
const DARK = 0.06;
/** Outline values from here on are surely on the object. */
const ON = 200;

/**
 * How far the colours of an object are its own, from 0 to 1. Null when it was
 * filmed from too few directions to tell. Chrome shows the room, and as the
 * phone goes round, that slides over it. So the colours of many places are
 * compared between pictures from clearly different directions. How bright or
 * tinted a whole picture is does not count, because each is exposed by itself.
 * Only pictures of one round are compared: once the object was turned over, the
 * room lies another way round for it.
 */
export function ownShare({ count: points, at, facing }: Points, maps: DepthMap[], reach: number, filmed?: Uint8Array): number | null {
  const seen: number[] = [];
  for (let i = 0; i < points; i++) if (!filmed || filmed[i]) seen.push(i);
  const places = spread(seen.length, PLACES).map((n) => seen[n]);
  const looks = spread(maps.length, TOLD_BY).map((i) => coloursOf(maps[i], places, at, facing, reach));
  const [low, high] = [SLID, FAR].map((degrees) => Math.cos((degrees * Math.PI) / 180));
  let [gone, all, count] = [0, 0, 0];
  looks.forEach((a, n) => {
    for (const b of looks.slice(n + 1)) {
      if (a.round !== b.round) continue;
      const both = places.flatMap((_, i) => {
        if (!a.shown[i] || !b.shown[i]) return [];
        const turned = a.way[i * 3] * b.way[i * 3] + a.way[i * 3 + 1] * b.way[i * 3 + 1] + a.way[i * 3 + 2] * b.way[i * 3 + 2];
        return turned < low && turned > high ? [i] : [];
      });
      if (both.length < IN_BOTH) continue;
      count += both.length;
      let [own, other, alike] = [0, 0, 0];
      for (let c = 0; c < 3; c++) {
        const [p, q] = [a, b].map(({ colour }) => both.reduce((sum, i) => sum + colour[i * 3 + c], 0) / both.length);
        for (const i of both) {
          const [u, v] = [a.colour[i * 3 + c] - p, b.colour[i * 3 + c] - q];
          own += u * u;
          other += v * v;
          alike += u * v;
        }
      }
      const says = Math.max(own, other);
      gone += says - alike;
      all += says + both.length * 3 * USUAL * USUAL;
    }
  });
  if (count < ENOUGH) return null;
  const share = gone / all;
  if (share > IN_DOUBT && share < THE_ROOMS && showsTheRoom(looks, places.map((i) => [facing[i * 3], facing[i * 3 + 1], facing[i * 3 + 2]]))) return 0;
  return Math.max(0, Math.min(1, (THE_ROOMS - share) / (THE_ROOMS - ITS_OWN)));
}

/** The colours of the places that a picture shows, as logarithms, and from which way it sees them. */
function coloursOf({ view: { camera: k, size, rgb, outline }, depth, round }: DepthMap, places: number[], at: Float32Array, facing: Float32Array, reach: number) {
  const from = positionOf(k);
  const [colour, way, shown] = [new Float32Array(places.length * 3), new Float32Array(places.length * 3), new Uint8Array(places.length)];
  const spot = (p: Vec3) => {
    const [x, y, z] = move(k, p);
    const [u, v] = [Math.floor((k.f * x) / z + k.cx), Math.floor((k.f * y) / z + k.cy)];
    return u < 0 || v < 0 || u >= size || v >= size ? null : { q: v * size + u, z };
  };
  places.forEach((i, n) => {
    const [p, facingTo] = [at, facing].map((list): Vec3 => [list[i * 3], list[i * 3 + 1], list[i * 3 + 2]]);
    const middle = spot(p);
    const to = normalize(subtract(from, p));
    if (!middle || Math.abs(depth[middle.q] - middle.z) > DEPTH_SLACK * reach || dot(to, facingTo) < SQUARE) return;
    const [a, b] = levelAxes(facingTo).map((axis) => scale(axis, (PLACE * reach) / 2));
    let count = 0;
    for (let across = -2; across <= 2; across++) {
      for (let up = -2; up <= 2; up++) {
        const other = spot(add(p, add(scale(a, across), scale(b, up))));
        if (!other || outline[other.q] < ON) continue;
        count++;
        for (let c = 0; c < 3; c++) colour[n * 3 + c] += Math.log(rgb[other.q * 3 + c] / 255 + DARK);
      }
    }
    // At the outline, most of what is around the place is not on the object.
    if (count < 13) return;
    for (let c = 0; c < 3; c++) colour[n * 3 + c] /= count;
    way.set(to, n * 3);
    shown[n] = 1;
  });
  return { colour, way, shown, round };
}

type Colours = ReturnType<typeof coloursOf>;

/**
 * Whether places change as much from another direction as a mirror would. On paint, a place looks like itself from
 * everywhere, and unlike another one. On a mirror, a place looks no more like itself than like another that shows the
 * same part of the room. Both are compared for the same places, so that a dark ceiling counts for both.
 */
function showsTheRoom(looks: Colours[], facings: Vec3[]): boolean {
  const [low, high, same, other] = [SLID, FAR, SAME_PART, OTHER_FACING].map((degrees) => Math.cos((degrees * Math.PI) / 180));
  const ways = looks.map(({ way, shown }) => facings.map((_, n): Vec3 | null => (shown[n] ? [way[n * 3], way[n * 3 + 1], way[n * 3 + 2]] : null)));
  const rooms = ways.map((look) => look.map((way, n) => way && subtract(scale(facings[n], 2 * dot(way, facings[n])), way)));
  const apart = (a: Colours, n: number, b: Colours, m: number) => {
    let sum = 0;
    for (let c = 0; c < 3; c++) sum += (a.colour[n * 3 + c] - b.colour[m * 3 + c]) ** 2;
    return sum / 3;
  };
  let [changed, unlike] = [0, 0];
  looks.forEach((look, a) => {
    for (let n = a % EVERY_PLACE; n < facings.length; n += EVERY_PLACE) {
      const [way, room] = [ways[a][n], rooms[a][n]];
      if (!way || !room) continue;
      const [itself, others] = [new Mean(), new Mean()];
      looks.forEach((from, b) => {
        if (b === a || from.round !== look.round) return;
        const again = ways[b][n];
        const turned = again ? dot(way, again) : 1;
        if (turned < low && turned > high) itself.add(apart(look, n, from, n));
        for (let m = (n + b) % EVERY_PARTNER; m < facings.length; m += EVERY_PARTNER) {
          const there = rooms[b][m];
          if (there && dot(room, there) > same && dot(facings[n], facings[m]) < other) others.add(apart(look, n, from, m));
        }
      });
      if (!itself.count || !others.count) continue;
      changed += itself.value - USUAL * USUAL;
      unlike += others.value;
    }
  });
  return changed > LIKE_A_MIRROR * unlike;
}

class Mean {
  count = 0;
  private sum = 0;
  add(value: number) {
    this.sum += value;
    this.count++;
  }
  get value(): number {
    return this.sum / this.count;
  }
}
