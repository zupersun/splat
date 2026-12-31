// Whether what shows on an object is on it, or is the room that it mirrors.

import type { DepthMap } from './depth';
import { spread } from './fit';
import type { Points } from './surface';
import { add, dot, levelAxes, move, normalize, positionOf, scale, subtract, type Vec3 } from './vec';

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
  return count < ENOUGH ? null : Math.max(0, Math.min(1, (THE_ROOMS - gone / all) / (THE_ROOMS - ITS_OWN)));
}

/** The colours of the places that a picture shows, as logarithms, and from which way it sees them. */
function coloursOf({ view: { camera: k, size, rgb, outline }, depth }: DepthMap, places: number[], at: Float32Array, facing: Float32Array, reach: number) {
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
  return { colour, way, shown };
}
