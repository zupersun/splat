// The pictures of one scan, sorted by how the object lay in each. The room
// tells where it lay still, and the print on it how it was turned in between.

import { triangulateN } from 'splat.js/geometry';
import { bodyOf } from '../body';
import { gatherByPrint, type Gathered, type Pictures, type PlacedGroup } from './byPrint';
import type { SolvedPicture, SolvedScan } from '../cameras/cameras';
import { grayIn, type PictureFeatures } from '../cameras/features';
import { matchAll } from '../cameras/matches';
import { handsOn, lineBetween, offLine, realHands, SMALLEST, stillGroups, straightRays, type Compared, type Sight } from './positions';
import type { Outline } from '../shot';
import { chain, dot, move, percentile, STILL, undo, type Motion, type Vec3 } from '../vec';

/** What the print tells about one resting position. */
export interface Turned {
  /** Positions with the same number were put together by their print. */
  bunch: number;
  /** Takes places on the object as they were in this position to where they were in the first of the bunch. */
  toFirst: Motion;
  /** Put together from pictures between which the object was turned, because it never lay still for long. */
  pieced: boolean;
  /** Other bunches it may well go with. `motion` takes places as they were in the first of its own bunch to where they were in the first of the other. */
  likely?: { bunch: number; motion: Motion; matching: number }[];
}

export interface Sorted {
  cameras: SolvedPicture[];
  /** Numbers of the pictures that show the object lying in the same way. */
  positions: number[][];
  /** One for each position. */
  turned: Turned[];
  /** Whether the points in the room still go with the cameras. */
  inRoom: boolean;
}

/** Pixels that some part of the object may be off in a picture, going by how few features tie it to the others. */
const LOOSE = 1;
/**
 * And when no other picture looks from within so many degrees. A juice box had
 * one side in a single good picture, at 1.08, and without it that side was
 * smeared. In 24 test scans, pictures up to here were off by 1 to 9 pixels,
 * which is too much to add to better ones, and beyond it by up to 200.
 */
const LOOSE_ALONE = 1.6;
const ALONE = 25;
/** Every position is shaped by itself first, which takes time. Smaller ones than the largest few are added to those instead. */
const MOST_POSITIONS = 6;

/** `around` holds cameras found from the object alone, for when it never lay still. */
export async function sortByPrint(
  scan: SolvedScan,
  features: (PictureFeatures | null)[],
  outlines: (Outline | null)[],
  hands: boolean[],
  log: (line: string) => void,
  around: SolvedPicture[] = [],
  alike?: Compared,
): Promise<Sorted> {
  const { focal, width, height, lens } = scan;
  const cameras = new Map(scan.cameras.map((camera) => [camera.picture, camera]));
  const usable = features.flatMap((found, picture) => {
    const outline = outlines[picture];
    return found?.object.n && outline ? [{ ...found, picture, outline }] : [];
  });
  const sights = usable.flatMap(({ picture, object, room, outline }): Sight[] => {
    const camera = cameras.get(picture);
    return camera ? [{ ...camera, object, room, outline, hand: hands[picture] }] : [];
  });
  const viewOf = new Map(usable.map(({ picture }, view) => [picture, view]));
  const pictures: Pictures = {
    views: await Promise.all(usable.map(async ({ picture, object, gray, colours, outline }) => ({
      camera: cameras.get(picture) ?? STILL, object, gray: await grayIn({ gray }), colours, outline: bodyOf(outline), rays: straightRays(object, focal, width, height, lens),
    }))),
    matches: await matchAll(usable.map(({ object }) => object), log),
    focal, width, height, lens,
  };
  // Two pictures that seem to lie the same may still be a small turn apart, and too little tells.
  const groups = stillGroups(sights, scan, alike)
    .map((group) => group.map((i) => viewOf.get(sights[i].picture)!))
    .filter((group) => group.length >= SMALLEST || (group.length > 2 && standsInRoom(pictures, group, scan.points)));
  const grouped = new Set(groups.flat());
  // The rest one by one. Even those that a hand is on, or that the room could not place, may show how others go together.
  usable.forEach((_, view) => { if (!grouped.has(view)) groups.push([view]); });
  const found = gatherByPrint(pictures, groups.sort((a, b) => a[0] - b[0]), new Map(around.flatMap((camera) => (viewOf.has(camera.picture) ? [[viewOf.get(camera.picture)!, camera]] : []))));
  const suspected = handsOn(usable.map(({ picture }) => hands[picture]));
  const real = new Map(realHands(sights, scan, alike).map((isReal, i) => [sights[i].picture, isReal]));
  const hand = usable.map(({ picture }, view) => real.get(picture) ?? suspected[view]);
  return positionsOf(found, usable.map(({ picture }, view) => ({ picture, camera: cameras.get(picture) ?? STILL, hand: hand[view] })));
}

/** How far away the object is, compared with what is seen around its lower half. In 57 groups of test pictures it was 0.8 to 0.94. */
const CLOSEST = 0.77;
const FURTHEST = 1;
/** Pixels off the line on which a spot must appear. */
const OFF = 3;
/** Room points around the object that are enough to compare with, and points on it. */
const ENOUGH = 5;

/**
 * Whether the object really lay still in a few pictures. When the phone hardly
 * moved, a small turn of the object looks the same as an object very close by.
 */
export function standsInRoom({ views, matches, focal, width }: Pick<Pictures, 'views' | 'matches' | 'focal' | 'width'>, group: number[], room: Vec3[]): boolean {
  const shares: number[] = [];
  for (const [n, j] of group.slice(1).entries()) {
    const i = group[n];
    const [a, b] = [views[i], views[j]];
    const line = lineBetween(a.camera, b.camera);
    const depths = matches(i, j).flatMap((pair) => {
      const rays = [a.rays[pair.a], b.rays[pair.b]];
      if (Math.abs(offLine(line, rays[0], rays[1])) * focal > OFF) return [];
      const at = triangulateN([a.camera, b.camera], rays);
      return at ? [move(a.camera, at)[2]] : [];
    });
    const { left, right, top, bottom } = around(a.outline, width, focal);
    const beside = room.flatMap((at) => {
      const [x, y, z] = move(a.camera, at);
      return z > 0 && x / z > left && x / z < right && y / z > top && y / z < bottom ? [z] : [];
    });
    if (depths.length >= ENOUGH && beside.length >= ENOUGH) shares.push(percentile(depths, 0.5) / percentile(beside, 0.5));
  }
  return shares.every((share) => share > CLOSEST && share < FURTHEST);
}

/** The lower half of the outline and a little around it, as rays with z = 1. */
function around({ mask, width: w, height: h }: Outline, width: number, focal: number) {
  let [left, top, right, bottom] = [w, h, 0, 0];
  mask.forEach((value, q) => {
    if (value < 128) return;
    const [x, y] = [q % w, Math.floor(q / w)];
    [left, top, right, bottom] = [Math.min(left, x), Math.min(top, y), Math.max(right, x), Math.max(bottom, y)];
  });
  const [size, each] = [Math.max(right - left, bottom - top), width / w / focal];
  return { left: (left - size * 0.3 - w / 2) * each, right: (right + size * 0.3 - w / 2) * each, top: (top + size * 0.4 - h / 2) * each, bottom: (top + size * 1.2 - h / 2) * each };
}

interface Taken {
  picture: number;
  camera: Motion;
  /** A hand hides part of the object, so the outline is wrong. */
  hand: boolean;
}

/** Small groups become part of the large one that shows most of the same. Without any large one they are a position together. */
export function positionsOf(found: Gathered[], taken: Taken[]): Sorted {
  const kept = found.map(({ groups, ...more }) => {
    const clear = groups.map((group) => ({ ...group, views: group.views.filter((view) => !taken[view].hand) })).filter(({ views }) => views.length);
    const isFirm = ({ views, loose }: PlacedGroup) => views.length >= SMALLEST || groups.length === 1 || loose <= LOOSE;
    const firm = clear.filter(isFirm).flatMap(({ views }) => views.map(more.from));
    const isAlone = (view: number) => firm.every((from) => dot(from, more.from(view)) < Math.cos((ALONE * Math.PI) / 180));
    return { ...more, groups: clear.filter((group) => isFirm(group) || (group.loose <= LOOSE_ALONE && group.views.some(isAlone))) };
  });
  const large = kept.flatMap(({ groups }) => groups).filter(({ views }) => views.length >= SMALLEST).sort((a, b) => b.views.length - a.views.length).slice(0, MOST_POSITIONS);
  const sorted: Sorted = { cameras: [], positions: [], turned: [], inRoom: found.every(({ inRoom }) => inRoom) };
  kept.forEach(({ groups, shared, likely }, bunch) => {
    let homes = groups.filter((group) => large.includes(group));
    const all = groups.flatMap(({ views }) => views);
    if (!homes.length && all.length >= SMALLEST) homes = [groups[0]];
    if (!homes.length) return;
    const members = new Map<PlacedGroup, PlacedGroup[]>(homes.map((home) => [home, [home]]));
    for (const group of groups) {
      if (homes.includes(group)) continue;
      const near = homes.map((home) => ({ home, common: home.views.reduce((sum, i) => sum + group.views.reduce((s, j) => s + shared(i, j), 0), 0) }));
      members.get(near.reduce((best, one) => (one.common > best.common ? one : best)).home)!.push(group);
    }
    for (const [home, more] of members) {
      const toFirst = undo(home.motion);
      const cameras = more.flatMap(({ views, motion }) => views.map((view) => ({ picture: taken[view].picture, ...chain(taken[view].camera, chain(motion, toFirst)) })));
      cameras.sort((a, b) => a.picture - b.picture);
      sorted.cameras.push(...cameras);
      sorted.positions.push(cameras.map(({ picture }) => picture));
      sorted.turned.push({ bunch, toFirst, pieced: home.views.length < SMALLEST, likely: likely.map(({ other, ...way }) => ({ bunch: other, ...way })) });
    }
  });
  return sorted;
}
