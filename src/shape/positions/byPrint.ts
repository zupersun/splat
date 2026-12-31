// The person may turn the object in many small steps, with a picture or two of
// each. That is too few to make a shape from, but what is printed on the object
// tells how it was turned. Starting from the way it lay in most pictures, the
// others are added one after another, as if the object had never moved.

import { triangulateN } from 'splat.js/geometry';
import { FEWER, type ObjectFeatures } from '../cameras/features';
import type { Matches } from '../cameras/matches';
import { lineBetween, offLine } from './positions';
import type { Lens, Outline } from '../shot';
import { standsFor } from '../cameras/threePoints';
import { add, chain, cross, degreesApart, dice, dot, length, levelAxes, move, multiply, normalize, percentile, positionOf, scale, solveSystem, STILL, subtract, turn, turnAround, undo, type Mat3, type Motion, type Vec3 } from '../vec';

/** One picture of the object. */
export interface PrintView {
  /** Where the room says the camera was. Without a room, anywhere will do. */
  camera: Motion;
  object: ObjectFeatures;
  /** Directions of the features, see straightRays. */
  rays: Vec3[];
  /** Of the whole picture, see PictureFeatures. */
  gray: Uint16Array;
  colours: Uint8Array;
  outline: Outline;
}

export interface Pictures {
  views: PrintView[];
  /** Features that look alike in two of the views. */
  matches: Matches;
  focal: number;
  width: number;
  height: number;
  lens: Lens;
}

/** Groups of pictures that were put together. */
export interface Gathered {
  groups: PlacedGroup[];
  /** Whether sizes and places are still those of the room. */
  inRoom: boolean;
  /** The direction from the object to the camera of a picture, as if the object had never moved. */
  from(i: number): Vec3;
  /** Points on the object that two pictures both show. */
  shared(i: number, j: number): number;
  /** Ways in which it may well go with others, though the print alone cannot be sure. */
  likely: Likely[];
}
export interface Likely {
  /** Number of the other in the list. */
  other: number;
  /** Takes places on the object as they were in the first group here to where they are in the first group of the other. */
  motion: Motion;
  /** Features that agree. */
  matching: number;
}
export interface PlacedGroup {
  views: number[];
  /** Takes places on the object as they were in the first group to where they are in this one. */
  motion: Motion;
  /** Pixels that some part of the object may be off in its pictures, going by how little ties them to the others. */
  loose: number;
}

/** Pixels that a feature may be off. The first is for finding, the second for keeping. */
const NEAR = 4;
const OFF = 2.5;
/** Degrees between two cameras, from which on they can place a point. */
const APART = 3;
/** Degrees between two cameras, from which on they see different sides. */
const OPPOSITE = 75;
/** Fewer matching features than this may be chance. */
const LEAST = 8;
/** Ways to place a group that are looked at closely. Things with the same print on two sides fit in more than one way. */
const WAYS = 3;
/** Tries to place one, fewer when there is more to check them against. */
const triesFor = (links: number) => Math.max(700, Math.min(4000, 600_000 / links));

/** A point on the object and the features that show it. */
interface Point {
  at: Vec3;
  seen: { view: number; feature: number }[];
  /** Directions in which the cameras in `seen` look at it. */
  from: Vec3[];
  /** Which way the surface faces there, once worked out. */
  facing?: Vec3;
  /** Whether its own pictures look the same there, when taken for flat. At an edge they do not. */
  flat?: boolean;
}
type Cameras = Map<number, Motion>;

/** Groups of pictures that were put together. */
interface Bunch {
  /** For every group, how the object was moved from the way it lay in the first one. */
  placed: Placed;
  cameras: Cameras;
  points: Point[];
  inRoom: boolean;
}
type Placed = Map<number[], Motion>;

function bunchOf(pictures: Pictures, placed: Placed, inRoom = true): Bunch {
  const cameras: Cameras = new Map();
  for (const [group, motion] of placed) for (const i of group) cameras.set(i, chain(pictures.views[i].camera, motion));
  return { placed, cameras, points: cameras.size > 1 ? findPoints(pictures, cameras) : [], inRoom };
}

/** A way to put one bunch with another: `motion` takes places in the other to places in the one. */
interface Way {
  motion: Motion;
  matching: number;
  /** See scoreOf. */
  score: number;
  /** Parts that look wrong. */
  wrong: number;
  /** Whether hardly any place on the object looks wrong, over all pictures. */
  fits: boolean;
  /** Parts of the pictures that look right. */
  right: number;
  /** Parts of the pictures with print that nothing is known about. */
  unknown: number;
  /** Places on the object where the print is surely the same, over all pictures. */
  agree: number;
  /** Likewise where it is surely different. */
  differ: number;
}

/**
 * `groups` holds the numbers of views between which the object did not move.
 * Those of several pictures come first, because what they show can be checked
 * both ways. A single picture of a carton's back fits onto the front as well,
 * so those wait until it is clear with which bunch they go best.
 * `start` holds cameras around the object that were found in another way, for
 * when it never lay still. They are checked first.
 */
export function gatherByPrint(pictures: Pictures, groups: number[][], start: Cameras = new Map()): Gathered[] {
  let bunches = groups.filter((group) => !start.has(group[0])).map((group) => bunchOf(pictures, new Map([[group, STILL]])));
  if (start.size) {
    const first = checked(pictures, start);
    bunches.push(first, ...[...start.keys()].filter((i) => !first.cameras.has(i)).map((i) => bunchOf(pictures, new Map([[[i], STILL]]))));
  }
  const several = () => bunches.filter((bunch) => bunch.cameras.size > 1);
  const known = new Map<Bunch, Map<Bunch, Way[]>>();
  /** Ways to put `one` onto `base`. */
  const ways = (base: Bunch, one: Bunch): Way[] => {
    let list = known.get(base);
    if (!list) known.set(base, (list = new Map()));
    let found = list.get(one);
    if (!found) {
      found = waysToPlace(pictures, base, one);
      list.set(one, found);
    }
    return found;
  };
  const knownExact = new Map<Bunch, Map<Bunch, Way[]>>();
  /** The same after lining each up exactly, which only helps the right ones. */
  const exactWays = (base: Bunch, one: Bunch): Way[] => {
    let list = knownExact.get(base);
    if (!list) knownExact.set(base, (list = new Map()));
    let found = list.get(one);
    if (!found) {
      found = ways(base, one).filter((way) => way.score > 0 || way.agree >= ENOUGH).map((way) => linedUp(pictures, base, one, way)).sort((a, b) => b.score - a.score);
      list.set(one, found);
    }
    return found;
  };
  const merge = (base: Bunch, more: { one: Bunch; way: Way }[]) => {
    const placed = new Map(base.placed);
    for (const { one, way } of more) for (const [group, motion] of one.placed) placed.set(group, chain(motion, way.motion));
    bunches = bunches.filter((bunch) => bunch !== base && !more.some(({ one }) => one === bunch));
    const merged = settle(pictures, bunchOf(pictures, placed, base.inRoom));
    // Which way the surface faces takes long to work out, and stays the same.
    for (const [from, R] of [[base, STILL.R], ...more.map(({ one, way }) => [one, way.motion.R] as const)] as [Bunch, Mat3][]) {
      const index = indexOf(from.points);
      for (const point of merged.points) {
        const before = !point.facing && point.seen.map(({ view, feature }) => index.get(keyOf(view, feature))).find((p) => p?.facing);
        if (before) Object.assign(point, { facing: turn(R, before.facing!), flat: before.flat });
      }
    }
    bunches.push(merged);
  };
  for (;;) {
    const list = several().sort((a, b) => b.points.length - a.points.length);
    let best = null as { base: Bunch; one: Bunch; way: Way } | null;
    for (const base of list) {
      for (const one of list.slice(list.indexOf(base) + 1)) {
        const way = sureWay(ways(base, one), SURE) ?? sureWay(exactWays(base, one), SURE);
        if (way && (!best || way.score > best.way.score)) best = { base, one, way };
      }
    }
    if (best) {
      merge(best.base, [best]);
      continue;
    }
    const joining = new Map<Bunch, { one: Bunch; way: Way }[]>();
    for (const one of bunches) {
      if (one.cameras.size > 1) continue;
      // One that also goes with another bunch waits until those are together.
      const fits = list.flatMap((base) => ways(base, one).flatMap((way) => (way.fits && way.wrong <= 1 + way.right * GLARE && way.score > LIKELY ? [{ base, way }] : [])));
      if (fits.length !== 1) continue;
      const { base, way }: { base: Bunch; way: Way } = fits[0];
      // With only one bunch there is nothing to mix it up with.
      if (!sureWay([way], SURE) || way.unknown > way.right * UNKNOWN || way.wrong > (list.length > 1 ? 1 : 1 + way.right * GLARE)) continue;
      joining.set(base, [...(joining.get(base) ?? []), { one, way }]);
    }
    for (const [base, more] of joining) merge(base, more);
    if (joining.size) continue;
    // Less sure ones only now, as every picture added may show more of the same.
    for (const find of [ways, exactWays]) {
      const rest: Bunch[] = best ? [] : list;
      for (const base of rest) {
        for (const one of list.slice(list.indexOf(base) + 1)) {
          const way = sureWay(find(base, one));
          if (way && (!best || way.score > best.way.score)) best = { base, one, way };
        }
      }
    }
    if (best) {
      merge(best.base, [best]);
      continue;
    }
    // The bunches stay apart, so waiting is over. What agrees far better with one of them belongs there.
    const late = bunches.flatMap((one) => {
      const placing = one.cameras.size > 1 ? [] : list.flatMap((base) => ways(base, one).map((way) => ({ base, one, way })));
      const clear = clearlyBest(placing.map(({ way }) => way));
      return placing.filter(({ way }) => way === clear);
    });
    if (!late.length) break;
    merge(late[0].base, late.filter(({ base }) => base === late[0].base));
  }
  const left = several();
  const likely = left.map((): Likely[] => []);
  left.forEach((a, i) => left.slice(i + 1).forEach((b) => (a.points.length < b.points.length ? exactWays(b, a) : exactWays(a, b))));
  /** Which of those that are left a bunch became part of, and how it lies there. */
  const homeOf = ({ placed }: Bunch) => {
    const [first] = placed.keys();
    const at = left.findIndex((bunch) => bunch.placed.has(first));
    return at < 0 || !left[at].inRoom ? null : { at, toIt: left[at].placed.get(first)! };
  };
  // Every pair that was compared on the way counts. Two positions may match clearly, but no longer once one of them is part of more.
  for (const [base, others] of knownExact) {
    for (const [one, ways] of others) {
      const [a, b] = one.cameras.size > 1 ? [homeOf(base), homeOf(one)] : [];
      if (!a || !b || a.at === b.at) continue;
      for (const { motion: way, matching } of ways.filter(isLikely)) {
        const motion = chain(undo(b.toIt), chain(way, a.toIt));
        likely[a.at].push({ other: b.at, motion, matching });
        likely[b.at].push({ other: a.at, motion: undo(motion), matching });
      }
    }
  }
  return left.map((bunch, at) => {
    const seenBy = new Map<number, Set<number>>();
    bunch.points.forEach(({ seen }, p) => { for (const { view } of seen) seenBy.set(view, (seenBy.get(view) ?? new Set()).add(p)); });
    const middle = middleOf(bunch.points);
    return {
      from: (i) => normalize(subtract(positionOf(bunch.cameras.get(i)!), middle)),
      groups: [...bunch.placed].map(([views, motion]) => ({ views, motion, loose: loosenessOf(pictures, bunch, views, motion) })),
      inRoom: bunch.inRoom,
      likely: likely[at],
      shared: (i, j) => [...(seenBy.get(i) ?? [])].filter((p) => seenBy.get(j)?.has(p)).length,
    };
  });
}

const middleOf = (points: Point[]) => [0, 1, 2].map((k) => percentile(points.map((point) => point.at[k]), 0.5)) as Vec3;

/** How far off a part of the object may be in the pictures of a group, in pixels, when each feature is off by one. */
function loosenessOf({ views, focal }: Pictures, { points }: Bunch, group: number[], motion: Motion): number {
  if (!points.length) return Infinity;
  const middle = move(motion, middleOf(points));
  const slopesOf = (camera: Motion, at: Vec3): number[][] => {
    const moved = move(motion, at);
    const [x, y, z] = move(camera, moved);
    const arm = subtract(moved, middle);
    return [x / z, y / z].map((v, row) => {
      const slope = [0, 1, 2].map((c) => (focal * (camera.R[row * 3 + c] - v * camera.R[6 + c])) / z) as Vec3;
      return [...cross(arm, slope), ...slope];
    });
  };
  const A = new Float64Array(36);
  for (const { at, seen } of points) {
    // A point that only this group shows says nothing about the others.
    if (seen.every(({ view }) => group.includes(view))) continue;
    for (const { view } of seen) {
      if (!group.includes(view)) continue;
      for (const slope of slopesOf(views[view].camera, at)) for (let r = 0; r < 6; r++) for (let c = 0; c < 6; c++) A[r * 6 + c] += slope[r] * slope[c];
    }
  }
  for (let r = 0; r < 6; r++) A[r * 7] = A[r * 7] * (1 + 1e-9) + 1e-9;
  const { camera } = views[group[0]];
  const every = Math.max(1, points.length / LOOKED_AT);
  const off: number[] = [];
  for (let n = 0; n < points.length; n += every) {
    const slopes = slopesOf(camera, points[Math.floor(n)].at);
    off.push(Math.sqrt(slopes.reduce((sum, slope) => sum + solveSystem(A.slice(), Float64Array.from(slope)).reduce((s, v, k) => s + v * slope[k], 0), 0)));
  }
  return percentile(off, 0.9);
}

/** The same way after fitting both bunches together exactly, looked at again. */
function linedUp(pictures: Pictures, base: Bunch, one: Bunch, way: Way): Way {
  const placed = new Map(base.placed);
  for (const [group, motion] of one.placed) placed.set(group, chain(motion, way.motion));
  const { placed: exact } = settle(pictures, bunchOf(pictures, placed));
  const [a, b] = [base, one].map((bunch) => bunchOf(pictures, new Map([...bunch.placed.keys()].map((group) => [group, exact.get(group)!]))));
  return { ...way, ...scoreOf(pictures, a, b, STILL) };
}

/** What two bunches must score together, for each picture that shows some of the same. The first will do when nothing better is left. */
const LIKELY = 1.5;
const SURE = 3;
/** And by how much more than in any other way. */
const CLEARLY = 2;
/**
 * Both sides of a carton may have the same print, though not all over. Put on
 * top of each other, they differ in the same places in every picture. So many
 * places may. Of 1129 ways to put groups of pictures from a real carton and ten
 * test objects together, no wrong one had fewer than 4 unless it hardly agreed
 * anywhere, and five in six of the right ones for the carton had at most 3.
 */
const STRAY = 3;
/** What the pictures must say together about a place to be believed, and what a picture must say to be counted. */
export const SURELY = 2;
const MUMBLE = 0.2;
/** So many parts must look right. */
const ENOUGH = 7;
/** Of a single picture's parts, so many may be unknown for every one that looks right. */
const UNKNOWN = 0.5;
/** And so many may look wrong. */
const GLARE = 0.15;

/**
 * With print that agrees in so many places a way is right, however little each
 * picture tells on average. In 17 test scans no wrong way that fits reached
 * more than 10. The right one for the first real carton had 17 to 34, while its
 * score was sometimes just too low. So it need not wait until single pictures
 * are added: one of those on the wrong side hides the right way.
 */
const PLENTY = 15;
/** Unless another way that fits agrees in more than this share of as many. */
const RIVAL = 0.5;

/** The way in which one bunch surely goes with another, if there is one. */
export function sureWay(ways: Way[], least = LIKELY): Way | null {
  const fitting = ways.filter((way) => way.fits);
  const [first, second] = fitting;
  if (!first || first.right < ENOUGH) return null;
  const rivalled = fitting.some((way) => way !== first && way.agree > first.agree * RIVAL);
  if (first.score > 0 && first.agree >= PLENTY && !rivalled) return first;
  if (first.score < least) return null;
  return second && first.score - second.score < CLEARLY ? null : first;
}

/**
 * What a way must score, in how many places it must agree, and how many may
 * contradict it for each of those, to be worth a closer look. With more
 * pictures more places contradict even a right way, by glare or a bend, so a
 * fixed number cannot tell. In 30 test scans 164 such ways were right and 12
 * wrong, all of a cube or a plain teapot. It is no proof: folding a real juice
 * box, with nearly the same print on its front and back, had 9 against 62.
 */
const WORTH_A_LOOK = 2;
const SEVERAL = 12;
const CONTRADICTED = 0.35;
export const isLikely = ({ score, agree, differ }: Pick<Way, 'score' | 'agree' | 'differ'>) => score >= WORTH_A_LOOK && agree >= SEVERAL && differ <= agree * CONTRADICTED;

/** The way in which a single picture goes with one of several bunches, when it agrees far less with the others. */
export function clearlyBest(ways: Way[]): Way | null {
  const [first, second] = ways.filter((way) => way.fits).sort((a, b) => b.agree - a.agree);
  if (!first || !sureWay([first], SURE) || first.agree < PLENTY || (second && second.agree > first.agree * RIVAL)) return null;
  return first.unknown > first.right * UNKNOWN || first.wrong > 1 ? null : first;
}

/** The bunch that the solver found, without the pictures that do not look the same as the rest. */
function checked(pictures: Pictures, start: Cameras): Bunch {
  const placed: Placed = new Map([...start].map(([i, camera]) => [[i], chain(undo(pictures.views[i].camera), camera)]));
  const doubted = [...placed].filter(([group, motion]) => {
    const rest = bunchOf(pictures, new Map([...placed].filter(([other]) => other !== group)), false);
    const { fits, score } = scoreOf(pictures, rest, bunchOf(pictures, new Map([[group, STILL]])), motion);
    return !fits || score < LIKELY;
  });
  for (const [group] of doubted) placed.delete(group);
  return bunchOf(pictures, placed, false);
}

/** Clearly different ways to put one bunch onto another, best first. */
function waysToPlace(pictures: Pictures, base: Bunch, one: Bunch): Way[] {
  const { views, matches } = pictures;
  const [index, own] = [indexOf(base.points), indexOf(one.points)];
  const links: Link[] = [];
  const seen = new Map<Point, Set<number>>();
  const link = (point: Point | undefined, view: number, feature: number, camera: Motion, ofOne: boolean) => {
    if (!point) return;
    const at = keyOf(view, feature);
    const known = seen.get(point) ?? new Set();
    if (known.has(at)) return;
    seen.set(point, known.add(at));
    links.push({ at: point.at, ray: views[view].rays[feature], feature: at, camera, ofOne });
  };
  for (const [i, camera] of one.cameras) {
    for (const [j, other] of base.cameras) {
      for (const { a, b } of matches(j, i)) {
        link(index.get(keyOf(j, a)), i, b, camera, false);
        link(own.get(keyOf(i, b)), j, a, other, true);
      }
    }
  }
  const ways: Way[] = [];
  const random = dice(5);
  let pool = links;
  for (let n = 0; n < WAYS; n++) {
    const found = fitLinks(pool, pictures.focal, random);
    if (!found) break;
    let motion = found;
    for (let round = 0; round < 4; round++) motion = improve(links, motion, pictures.focal);
    const agreeing = new Set(links.filter((l) => offBy(l, motion, pictures.focal) < NEAR).map((l) => l.feature)).size;
    pool = pool.filter((l) => offBy(l, motion, pictures.focal) > 2 * NEAR && offBy(l, found, pictures.focal) > NEAR);
    if (agreeing < LEAST || ways.some((way) => degreesApart(way.motion.R, motion.R) < SAME)) continue;
    ways.push({ motion, matching: agreeing, ...scoreOf(pictures, base, one, motion) });
  }
  return ways.sort((a, b) => b.score - a.score);
}

/** Turns closer together than this many degrees are the same. */
const SAME = 5;

/** A point on one side and a feature that shows it on the other. */
interface Link {
  at: Vec3;
  ray: Vec3;
  feature: number;
  camera: Motion;
  /** The point is in the bunch to be placed, and the feature in the other. Otherwise the other way round. */
  ofOne: boolean;
}

/** Pixels between a feature and where the point would appear. */
function offBy({ at, ray, camera, ofOne }: Link, motion: Motion, focal: number): number {
  const moved: Vec3 = ofOne ? turn([motion.R[0], motion.R[3], motion.R[6], motion.R[1], motion.R[4], motion.R[7], motion.R[2], motion.R[5], motion.R[8]], subtract(at, motion.t)) : move(motion, at);
  return offRay(camera, moved, ray) * focal;
}
function offRay(camera: Motion, at: Vec3, ray: Vec3): number {
  const [x, y, z] = move(camera, at);
  return z > 0 ? Math.hypot(x / z - ray[0], y / z - ray[1]) : 1e9;
}

/** Closer to the limit than this share, rounding could decide, so offBy does. */
const UNSURE = 1e-6;

/**
 * Counts the links that are less than NEAR off, exactly as offBy says, for one
 * motion after another. Nearly all the time that placing by print takes goes
 * here, so the numbers are in plain rows and every camera is moved only once.
 * It may stop early when more than `least` can no longer be reached.
 */
function counter(together: Map<Motion, Link[]>, focal: number): (motion: Motion, least: number) => number {
  // Links from the same camera, and with the point on the same side.
  const lots = [...together].flatMap(([camera, list]) =>
    [false, true].map((ofOne) => ({ camera, ofOne, links: list.filter((l) => l.ofOne === ofOne) })).filter(({ links }) => links.length),
  ).map((lot) => ({ ...lot, rows: Float64Array.from(lot.links.flatMap(({ at, ray }) => [...at, ray[0], ray[1]])) }));
  const all = lots.reduce((sum, { links }) => sum + links.length, 0);
  const limit = (NEAR / focal) ** 2;
  const [low, high] = [limit * (1 - UNSURE), limit * (1 + UNSURE)];
  return (motion, least) => {
    const back = undo(motion);
    let [count, left] = [0, all];
    for (const { camera, ofOne, links, rows } of lots) {
      const { R, t } = chain(camera, ofOne ? back : motion);
      const [a, b, c, d, e, f, g, h, i] = R;
      const [tx, ty, tz] = t;
      for (let n = 0, p = 0; n < links.length; n++, p += 5) {
        const x = rows[p];
        const y = rows[p + 1];
        const z = rows[p + 2];
        const deep = g * x + h * y + i * z + tz;
        const u = a * x + b * y + c * z + tx - rows[p + 3] * deep;
        const v = d * x + e * y + f * z + ty - rows[p + 4] * deep;
        const off = u * u + v * v;
        const square = deep * deep;
        if (off > high * square && square > UNSURE) continue;
        if (off < low * square && square > UNSURE ? deep > 0 : offBy(links[n], motion, focal) < NEAR) count++;
      }
      left -= links.length;
      if (count + left <= least) break;
    }
    return count;
  };
}

/** The motion that most links agree on. */
function fitLinks(links: Link[], focal: number, random: () => number): Motion | null {
  const together = new Map<Motion, Link[]>();
  for (const link of links) {
    const list = together.get(link.camera);
    if (list) list.push(link);
    else together.set(link.camera, [link]);
  }
  const agreeing = counter(together, focal);
  let best: { count: number; motion: Motion | null } = { count: LEAST - 1, motion: null };
  let tries = triesFor(links.length);
  for (let i = 0; i < tries; i++) {
    const first = links[Math.floor(random() * links.length)];
    const same = first && together.get(first.camera)!;
    if (!same || same.length < 3) continue;
    const three = [first, ...[0, 0].map(() => same[Math.floor(random() * same.length)])];
    if (new Set(three.map((l) => l.feature)).size < 3 || new Set(three.map((l) => l.at)).size < 3) continue;
    for (const { R, C } of standsFor(three.map((l) => l.at), three.map((l) => normalize(l.ray)))) {
      const pose = { R, t: scale(turn(R, C), -1) };
      const motion = first.ofOne ? chain(undo(pose), first.camera) : chain(undo(first.camera), pose);
      const count = agreeing(motion, best.count);
      if (count <= best.count) continue;
      best = { count, motion };
      tries = Math.min(tries, i + 1 + Math.log(0.001) / Math.log(1 - (count / links.length) ** 3 / 2));
    }
  }
  return best.motion;
}

/** Turns about `centre`, then slides. */
function nudged(motion: Motion, centre: Vec3, by: ArrayLike<number>, from = 0): Motion {
  const spin: Vec3 = [by[from], by[from + 1], by[from + 2]];
  const angle = length(spin);
  const R = angle ? turnAround(scale(spin, 1 / angle), angle) : STILL.R;
  return { R: multiply(R, motion.R), t: add(add(turn(R, subtract(motion.t, centre)), centre), [by[from + 3], by[from + 4], by[from + 5]]) };
}

const STEP = 1e-5;
/** One step towards the best fit, in which links far off count little. */
function improve(links: Link[], motion: Motion, focal: number): Motion {
  const near = links.filter((l) => offBy(l, motion, focal) < NEAR * 1.5);
  if (near.length < 4) return motion;
  const middle = scale(near.reduce<Vec3>((sum, l) => add(sum, l.ofOne ? l.at : move(motion, l.at)), [0, 0, 0]), 1 / near.length);
  const A = new Float64Array(36);
  const b = new Float64Array(6);
  const ways = Array.from({ length: 6 }, (_, k) => nudged(motion, middle, Array.from({ length: 6 }, (_, j) => (j === k ? STEP : 0))));
  for (const link of near) {
    const off = offBy(link, motion, focal);
    const slopes = ways.map((way) => (offBy(link, way, focal) - off) / STEP);
    const weight = 1 / Math.max(1, off);
    for (let r = 0; r < 6; r++) {
      b[r] -= weight * slopes[r] * off;
      for (let c = 0; c < 6; c++) A[r * 6 + c] += weight * slopes[r] * slopes[c];
    }
  }
  for (let r = 0; r < 6; r++) A[r * 7] = A[r * 7] * 1.001 + 1e-9;
  const next = nudged(motion, middle, solveSystem(A, b));
  const cost = (m: Motion) => links.reduce((sum, l) => sum + Math.min(NEAR, offBy(l, m, focal)), 0);
  return cost(next) < cost(motion) ? next : motion;
}

const FEATURES = 1 << 16;
const keyOf = (view: number, feature: number) => view * FEATURES + feature;
function indexOf(points: Point[]): Map<number, Point> {
  const out = new Map<number, Point>();
  for (const point of points) for (const { view, feature } of point.seen) out.set(keyOf(view, feature), point);
  return out;
}

/** Points that features in two or more pictures agree on. */
function findPoints({ views, matches, focal }: Pictures, cameras: Cameras): Point[] {
  const parent = new Map<number, number>();
  const root = (key: number): number => {
    let at = key;
    for (let up = parent.get(at); up !== undefined && up !== at; up = parent.get(at)) at = up;
    parent.set(key, at);
    return at;
  };
  const all = [...cameras].sort(([a], [b]) => a - b);
  all.forEach(([i, a], n) => {
    for (const [j, b] of all.slice(n + 1)) {
      // Nobody sees the same spot from there. What looks the same is the print on another side.
      if (dot([a.R[6], a.R[7], a.R[8]], [b.R[6], b.R[7], b.R[8]]) < Math.cos((OPPOSITE * Math.PI) / 180)) continue;
      const line = lineBetween(a, b);
      for (const pair of matches(i, j)) if (Math.abs(offLine(line, views[i].rays[pair.a], views[j].rays[pair.b])) * focal < OFF) parent.set(root(keyOf(i, pair.a)), root(keyOf(j, pair.b)));
    }
  });
  const together = new Map<number, number[]>();
  for (const key of parent.keys()) {
    const at = root(key);
    const list = together.get(at);
    if (list) list.push(key);
    else together.set(at, [key]);
  }
  const out: Point[] = [];
  for (const keys of together.values()) {
    let seen = keys.map((key) => ({ view: Math.floor(key / FEATURES), feature: key % FEATURES }));
    while (seen.length >= 2) {
      const at = triangulateN(seen.map(({ view }) => cameras.get(view)!), seen.map(({ view, feature }) => views[view].rays[feature]));
      if (!at) break;
      const off = seen.map(({ view, feature }) => offRay(cameras.get(view)!, at, views[view].rays[feature]) * focal);
      const worst = off.indexOf(Math.max(...off));
      if (off[worst] > OFF) {
        seen = seen.filter((_, k) => k !== worst);
        continue;
      }
      const from = seen.map(({ view }) => normalize(subtract(at, positionOf(cameras.get(view)!))));
      if (from.some((a) => from.some((b) => dot(a, b) < Math.cos((APART * Math.PI) / 180)))) out.push({ at, seen, from });
      break;
    }
  }
  return out;
}

/** Spots are compared on squares of so many by so many, so many pixels apart. */
const SQUARE = 9;
const SPACING = 1.6;
/** They may be off by so many pixels. */
const SHIFT = 3;
/** Degrees between two cameras to which a spot is compared. */
const ALIKE = 60;
/** The least a surface must face a camera to be seen well, as a cosine. */
const SEEN = 0.45;
/** The same for both cameras when they are more than so many degrees apart. */
const WELL_SEEN = 0.6;
const WIDE = 30;
/** Points compared for each picture. */
const LOOKED_AT = 150;
/** A large prime. */
const SPREAD = 7919;
/** The object is divided in cells, so many across a picture of it. */
const CELLS = 5;
/**
 * How often two squares that show the same spot correlate above GOOD, and how
 * often below BAD, with 5, 15, 25, 35 and more degrees between the cameras. Different
 * spots do so whatever the angle. From the first real scan with print.
 */
const GOOD = 0.6;
const BAD = 0.4;
const SAME_SPOT: [good: number, bad: number][] = [[0.9, 0.06], [0.75, 0.17], [0.6, 0.3], [0.48, 0.4], [0.42, 0.42]];
const OTHER_SPOT = [0.1, 0.67];
/** Pictures of a group that are looked at. */
const MANY = 12;
/** What the points in a cell must say together for it to count as right or wrong. */
const TELLS = 1.5;
/** The chance that a cell of the right place looks wrong, from glare or a hand, and that one of a wrong place looks right, from print that repeats. */
const HIDDEN = 0.05;
const REPEATED = 0.2;

/**
 * How well pictures of the group look like what is already there, all over the
 * object. Matching features alone cannot tell the front of a carton from a back
 * with the same print; the sides next to them can. So every part counts once,
 * and one that looks wrong counts more than one that looks right.
 */
function scoreOf(pictures: Pictures, base: Bunch, one: Bunch, motion: Motion): Omit<Way, 'motion' | 'matching'> {
  const all = [...one.cameras];
  const some = all.length > MANY ? Array.from({ length: MANY }, (_, k) => all[Math.floor(((k + 0.5) * all.length) / MANY)]) : all;
  // The motion takes places as they are in the base to where they are in the other.
  const back = undo(motion);
  const on = placesOn([...base.points.map((point) => point.at), ...one.points.map((point) => move(back, point.at))]);
  const places = new Map<string, Map<number, number>>();
  const tell = (i: number, at: Vec3, facing: Vec3, value: number) => {
    const place = on(at, facing);
    const said = places.get(place) ?? new Map<number, number>();
    places.set(place, said.set(i, (said.get(i) ?? 0) + value));
  };
  const cells = some.map(([i, camera]) => lookAt(pictures, base, i, chain(camera, motion), tell));
  const unknown = cells.reduce((sum, seen, n) => sum + printed(pictures, some[n][0]).filter((cell) => Math.abs(seen.get(cell) ?? 0) < TELLS).length, 0);
  // The other way round, its own points must show in the nearest pictures of the other.
  if (one.points.length) {
    const middle = middleOf(one.points);
    const wayOf = (camera: Motion) => normalize(subtract(middle, positionOf(camera)));
    const others = [...base.cameras].map(([i, camera]) => ({ i, camera: chain(camera, back) })).map((o) => ({ ...o, way: wayOf(o.camera) }));
    const nearest = new Set(some.map(([, camera]) => others.reduce((best, o) => (dot(o.way, wayOf(camera)) > dot(best.way, wayOf(camera)) ? o : best))));
    for (const { i, camera } of nearest) cells.push(lookAt(pictures, one, i, camera, (i, at, facing, value) => tell(i, move(back, at), turn(back.R, facing), value)));
  }
  const values = cells.flatMap((seen) => [...seen.values()]);
  let sum = 0;
  for (const value of values) {
    const more = Math.exp(Math.min(50, value));
    sum += Math.log(((1 - HIDDEN) * more + HIDDEN) / (REPEATED * more + 1 - REPEATED));
  }
  const compared = cells.filter((seen) => [...seen.values()].some((value) => Math.abs(value) > TELLS)).length;
  const count = (list: Iterable<number>, sign: number, least = TELLS) => [...list].filter((value) => value * sign > least).length;
  const [right, wrong] = [count(values, 1), count(values, -1)];
  const surely = [...places.values()].map(together);
  const [agree, differ] = [count(surely, 1, SURELY), count(surely, -1, SURELY)];
  const fits = differ <= STRAY;
  return { score: sum / Math.max(1, compared), fits, right, wrong, unknown, agree, differ };
}

/**
 * What pictures say together about one place. Many are taken from nearly the
 * same spot, and repeat each other: seven that saw a side at a slant each said
 * a little against it, and together outvoted what was clear. So it takes four
 * times as many to say twice as much.
 */
export function together(said: Map<number, number>): number {
  const values = [...said.values()].filter((value) => Math.abs(value) > MUMBLE);
  return values.reduce((sum, value) => sum + value, 0) / Math.sqrt(Math.max(1, values.length));
}

/** Divides the object in places, so many along its longest side, and by the way they face. */
const PLACES = 5;
function placesOn(points: Vec3[]): (at: Vec3, facing: Vec3) => string {
  const [low, high] = [0.05, 0.95].map((share) => [0, 1, 2].map((k) => percentile(points.map((at) => at[k]), share)));
  const size = Math.max(...high.map((v, k) => v - low[k]));
  return (at, facing) => [...at.map((v, k) => Math.floor(((v - low[k]) / size) * PLACES)), ...facing.map(Math.round)].join();
}

/** So many features make a part of the object one with print. */
const PRINT = 3;

function printed(pictures: Pictures, i: number): number[] {
  const { n, x, y } = pictures.views[i].object;
  const box = boxOf(pictures, i);
  const count = new Map<number, number>();
  for (let k = 0; k < n; k++) count.set(cellOf(box, x[k], y[k]), (count.get(cellOf(box, x[k], y[k])) ?? 0) + 1);
  return [...count].flatMap(([cell, features]) => (features >= PRINT ? [cell] : []));
}

function cellOf({ left, top, size }: Box, x: number, y: number): number {
  const cell = (v: number) => Math.max(0, Math.min(CELLS - 1, Math.floor((v / size) * CELLS)));
  return cell(y - top) * CELLS + cell(x - left);
}

/** For each part of the object in picture i, how much the points of a bunch speak for this camera, as a logarithm. */
function lookAt(pictures: Pictures, { points, cameras }: Bunch, i: number, camera: Motion, tell: (i: number, at: Vec3, facing: Vec3, value: number) => void): Map<number, number> {
  const from = positionOf(camera);
  const near = points.flatMap((point) => {
    const way = normalize(subtract(point.at, from));
    let nearest = { close: Math.cos((ALIKE * Math.PI) / 180), k: -1 };
    point.from.forEach((other, k) => {
      const close = dot(way, other);
      if (close > nearest.close) nearest = { close, k };
    });
    return nearest.k < 0 ? [] : [{ point, way, ...nearest }];
  });
  const cells = new Map<number, number>();
  const box = boxOf(pictures, i);
  let looked = 0;
  // All over the list, whatever the order it is in.
  for (let n = 0; n < near.length && looked < LOOKED_AT; n++) {
    const { point, way, close, k } = near[(n * SPREAD) % near.length];
    if (!point.facing) Object.assign(point, facingAt(pictures, cameras, point));
    if (!point.facing || !point.flat) continue;
    const [faces, other] = [-dot(point.facing, way), -dot(point.facing, point.from[k])];
    if (Math.min(faces, other) < SEEN || (close < Math.cos((WIDE * Math.PI) / 180) && Math.min(faces, other) < WELL_SEEN)) continue;
    const { view } = point.seen[k];
    const alike = compare(pictures, point, view, cameras.get(view)!, i, camera);
    if (alike == null) continue;
    looked++;
    const value = says(alike, (Math.acos(Math.min(1, close)) * 180) / Math.PI);
    const key = cellOf(box, ...project(pictures, camera, point.at));
    cells.set(key, (cells.get(key) ?? 0) + value);
    tell(i, point.at, point.facing, value);
  }
  return cells;
}

/** How much more likely this is for the same spot than for another, as a logarithm. */
function says(alike: number, degrees: number): number {
  if (alike >= BAD && alike <= GOOD) return 0;
  const which = alike > GOOD ? 0 : 1;
  const at = Math.max(0, Math.min(SAME_SPOT.length - 1.001, degrees / 10 - 0.5));
  const [low, high] = [0, 1].map((k) => SAME_SPOT[Math.floor(at) + k][which]) as [number, number];
  return Math.log((low + (high - low) * (at % 1)) / OTHER_SPOT[which]!);
}

interface Box {
  left: number;
  top: number;
  size: number;
}
const boxes = new WeakMap<Outline, Box>();

function boxOf({ views, width }: Pictures, i: number): Box {
  const { outline } = views[i];
  const known = boxes.get(outline);
  if (known) return known;
  const { mask, width: w, height: h } = outline;
  let [left, top, right, bottom] = [w, h, 0, 0];
  for (let q = 0; q < mask.length; q++) {
    if (mask[q] < 128) continue;
    const [x, y] = [q % w, Math.floor(q / w)];
    [left, top, right, bottom] = [Math.min(left, x), Math.min(top, y), Math.max(right, x + 1), Math.max(bottom, y + 1)];
  }
  const grow = width / w;
  const box = { left: left * grow, top: top * grow, size: Math.max(right - left, bottom - top) * grow };
  boxes.set(outline, box);
  return box;
}

function project({ focal, width, height, lens: { k1, k2 } }: Pictures, camera: Motion, at: Vec3): [number, number] {
  const [x, y, z] = move(camera, at);
  const [u, v] = [x / z, y / z];
  const r2 = u * u + v * v;
  const bend = (1 + k1 * r2 + k2 * r2 * r2) * focal;
  return [u * bend + width / 2, v * bend + height / 2];
}

/**
 * How alike the surroundings of a point look in two pictures, at most 1. Null
 * where there is nothing to compare. All that counts is whether that is above
 * GOOD or below BAD, so it stops at the first shift that is clearly good.
 */
function compare(pictures: Pictures, point: Point, i: number, a: Motion, j: number, b: Motion): number | null {
  const { views, width, height } = pictures;
  const { at, facing } = point;
  const [x, y] = project(pictures, b, at);
  const { mask, width: w, height: h } = views[j].outline;
  const [u, v] = [Math.floor((x / width) * w), Math.floor((y / height) * h)];
  // Where the other picture shows no object, there should be no point.
  if (!(u >= 0 && v >= 0 && u < w && v < h) || mask[v * w + u] < 128) return -1;
  if (coloursApart(pictures, i, a, j, b, at) > OTHER_COLOUR) return -1;
  const spots = spotsAround(at, facing!, stepAt(pictures, at, [a, b]));
  const mine = lightAt(pictures, i, a, spots);
  if (level(mine) < FAINT) return null;
  // A shift by whole pixels leaves the shares of the four pixels around a spot as they are.
  const { gray } = views[j];
  const [corner, shares] = [new Int32Array(spots.length), new Float32Array(spots.length * 4)];
  for (let k = 0; k < spots.length; k++) {
    const place = project(pictures, b, spots[k]);
    const [p, q] = [place[0] - 0.5, place[1] - 0.5];
    if (!(p >= SHIFT && q >= SHIFT && p < width - SHIFT - 1 && q < height - SHIFT - 1)) return null;
    const [fp, fq] = [p % 1, q % 1];
    corner[k] = Math.floor(q) * width + Math.floor(p);
    shares.set([(1 - fp) * (1 - fq), fp * (1 - fq), (1 - fp) * fq, fp * fq], k * 4);
  }
  let best = -1;
  for (const shift of SHIFTS) {
    const move = shift[1] * width + shift[0];
    let [sum, squares, both] = [0, 0, 0];
    for (let k = 0, s = 0; k < corner.length; k++, s += 4) {
      const at = corner[k] + move;
      const light = gray[at] * shares[s] + gray[at + 1] * shares[s + 1] + gray[at + width] * shares[s + 2] + gray[at + width + 1] * shares[s + 3];
      sum += light;
      squares += light * light;
      both += light * mine[k];
    }
    // The average of `mine` is 0, so that of the others need not be taken out.
    const spread = squares - (sum * sum) / corner.length;
    if (!(spread >= (FAINT / 3) ** 2 * corner.length)) continue;
    best = Math.max(best, both / Math.sqrt(spread));
    if (best > GOOD + UNSURE) break;
  }
  return best;
}

/** The smallest first, because those are the likeliest. */
const SHIFTS = Array.from({ length: (2 * SHIFT + 1) ** 2 }, (_, n) => [(n % (2 * SHIFT + 1)) - SHIFT, Math.floor(n / (2 * SHIFT + 1)) - SHIFT]).sort((a, b) => Math.hypot(...a) - Math.hypot(...b));

/** On the object, so that the squares are as large as set in the picture from closest by. */
const stepAt = ({ focal }: Pictures, at: Vec3, cameras: Motion[]) => (SPACING * Math.max(...cameras.map((camera) => move(camera, at)[2]))) / focal;

function spotsAround(at: Vec3, facing: Vec3, step: number): Vec3[] {
  const [r, d] = levelAxes(facing);
  const middle = (SQUARE - 1) / 2;
  const out: Vec3[] = [];
  for (let v = -middle * step, row = 0; row < SQUARE; row++, v += step) {
    for (let u = -middle * step, k = 0; k < SQUARE; k++, u += step) out.push([at[0] + r[0] * u + d[0] * v, at[1] + r[1] * u + d[1] * v, at[2] + r[2] * u + d[2] * v]);
  }
  return out;
}

function lightAt({ views, width, height, focal, lens }: Pictures, i: number, { R, t }: Motion, spots: Vec3[]): Float64Array {
  const { gray } = views[i];
  const out = new Float64Array(spots.length);
  for (let k = 0; k < spots.length; k++) {
    const [x, y, z] = spots[k];
    const deep = R[6] * x + R[7] * y + R[8] * z + t[2];
    const u = (R[0] * x + R[1] * y + R[2] * z + t[0]) / deep;
    const v = (R[3] * x + R[4] * y + R[5] * z + t[1]) / deep;
    const r2 = u * u + v * v;
    const bend = (1 + lens.k1 * r2 + lens.k2 * r2 * r2) * focal;
    out[k] = brightness(gray, width, height, u * bend + width / 2, v * bend + height / 2);
  }
  return out;
}

function product(a: Float64Array, b: Float64Array): number {
  let sum = 0;
  for (let k = 0; k < a.length; k++) sum += a[k] * b[k];
  return sum;
}

/** Ways the surface may face are tried at these degrees from the cameras, in so many directions. */
const [LEANS, AROUND] = [[25, 50], 6];
/** Prefers facing the cameras when others fit no better. */
const LEAN_COST = 0.03;
/** How alike its pictures must then be. */
const FLAT = 0.75;

/** The way the surface must face at a point for its pictures to look the same. */
function facingAt(pictures: Pictures, cameras: Cameras, { at, seen, from }: Point): { facing: Vec3; flat: boolean } {
  const ahead = scale(normalize(from.reduce(add)), -1);
  const some = seen.length > 4 ? [0, 1, 2, 3].map((k) => seen[Math.floor(((k + 0.5) * seen.length) / 4)]) : seen;
  const [side, up] = levelAxes(ahead);
  const step = stepAt(pictures, at, some.map(({ view }) => cameras.get(view)!));
  let best = { value: -Infinity, alike: 0, facing: ahead };
  const attempt = (facing: Vec3, cost: number) => {
    const spots = spotsAround(at, facing, step);
    const lights = some.map(({ view }) => lightAt(pictures, view, cameras.get(view)!, spots));
    for (const light of lights) level(light);
    let [sum, count] = [0, 0];
    lights.forEach((a, n) => { for (const b of lights.slice(n + 1)) { sum += product(a, b); count++; } });
    if (sum / count - cost > best.value) best = { value: sum / count - cost, alike: sum / count, facing };
  };
  attempt(ahead, 0);
  LEANS.forEach((degrees, n) => {
    const lean = (degrees * Math.PI) / 180;
    for (let k = 0; k < AROUND; k++) {
      const way = (k * 2 * Math.PI) / AROUND;
      attempt(add(scale(ahead, Math.cos(lean)), scale(add(scale(side, Math.cos(way)), scale(up, Math.sin(way))), Math.sin(lean))), (n + 1) * LEAN_COST);
    }
  });
  return { facing: best.facing, flat: best.alike > FLAT };
}

/** Colours further apart than this, in shares, are different. */
const OTHER_COLOUR = 0.15;
/** Added to a colour before taking shares, so that dark spots have no wild ones. */
const DARK = 40;

/** Between a point in one picture and the most similar spot right around it in another. */
function coloursApart(pictures: Pictures, i: number, a: Motion, j: number, b: Motion, at: Vec3): number {
  const [w, h] = [Math.floor(pictures.width / FEWER), Math.floor(pictures.height / FEWER)];
  const tint = (view: number, x: number, y: number): Vec3 => {
    const q = Math.max(0, Math.min(h - 1, y)) * w + Math.max(0, Math.min(w - 1, x));
    const [r, g, b] = pictures.views[view].colours.subarray(q * 3, q * 3 + 3);
    const all = r + g + b + DARK;
    return [r / all, g / all, b / all];
  };
  const [p, q] = [project(pictures, a, at), project(pictures, b, at)].map(([x, y]) => [Math.floor(x / FEWER), Math.floor(y / FEWER)]);
  const mine = tint(i, p[0], p[1]);
  let least = Infinity;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const other = tint(j, q[0] + dx, q[1] + dy);
      least = Math.min(least, Math.abs(mine[0] - other[0]) + Math.abs(mine[1] - other[1]) + Math.abs(mine[2] - other[2]));
    }
  }
  return least;
}

/** Less contrast than this, from 0 to 1, is noise. */
const FAINT = 0.012 * 65535;

/** Takes the average out and scales to length 1. Returns the contrast there was. */
function level(values: Float64Array): number {
  let [sum, squares] = [0, 0];
  for (const v of values) sum += v;
  const mean = sum / values.length;
  for (let k = 0; k < values.length; k++) squares += (values[k] -= mean) ** 2;
  const size = Math.sqrt(squares);
  for (let k = 0; k < values.length; k++) values[k] /= size || 1;
  return size / Math.sqrt(values.length);
}

function brightness(gray: Uint16Array, width: number, height: number, x: number, y: number): number {
  const u = Math.max(0, Math.min(width - 1.001, x - 0.5));
  const v = Math.max(0, Math.min(height - 1.001, y - 0.5));
  const left = Math.floor(u);
  const top = Math.floor(v);
  const at = top * width + left;
  const fx = u - left;
  const fy = v - top;
  return (gray[at] * (1 - fx) + gray[at + 1] * fx) * (1 - fy) + (gray[at + width] * (1 - fx) + gray[at + width + 1] * fx) * fy;
}

/** Moves all groups and points a little, until every feature is as close as possible to its point. The first group stays. */
function settle(pictures: Pictures, bunch: Bunch, rounds = 6): Bunch {
  const { views, focal } = pictures;
  const { points, placed, inRoom } = bunch;
  const groups = [...placed.keys()];
  const motions = [...placed.values()];
  const n = (groups.length - 1) * 6;
  const groupOf = new Map(groups.flatMap((group, g) => group.map((i) => [i, g] as const)));
  if (!n || !points.length) return bunch;
  const middle: Vec3 = [0, 1, 2].map((k) => percentile(points.map((p) => p.at[k]), 0.5)) as Vec3;
  const centres = motions.map((motion) => move(motion, middle));
  const total = (at: Motion[], where: Vec3[]) => {
    let sum = 0;
    points.forEach(({ seen }, p) => {
      for (const { view, feature } of seen) sum += lossOf(offRay(chain(views[view].camera, at[groupOf.get(view)!]), where[p], views[view].rays[feature]) * focal);
    });
    return sum;
  };
  let now = motions;
  let where = points.map((p) => p.at);
  let cost = total(now, where);
  let damping = 1e-3;
  for (let round = 0; round < rounds; round++) {
    const A = new Float64Array(n * n);
    const b = new Float64Array(n);
    const back: { inverse: Mat3; g: Vec3; blocks: Map<number, Float64Array> }[] = [];
    points.forEach(({ seen }, p) => {
      const V = new Float64Array(9);
      const g: Vec3 = [0, 0, 0];
      const blocks = new Map<number, Float64Array>();
      for (const { view, feature } of seen) {
        const k = groupOf.get(view)!;
        const { camera, rays } = views[view];
        const moved = move(now[k], where[p]);
        const [x, y, z] = move(camera, moved);
        const [ru, rv] = [(x / z - rays[feature][0]) * focal, (y / z - rays[feature][1]) * focal];
        const weight = Math.min(1, 1 / Math.hypot(ru, rv));
        const arm = subtract(moved, centres[k]);
        // How the two pixels change with the point in the room, row by row.
        const R = camera.R;
        for (const [r, slope] of [
          [ru, [0, 1, 2].map((c) => (focal * (R[c] - (x / z) * R[6 + c])) / z) as Vec3],
          [rv, [0, 1, 2].map((c) => (focal * (R[3 + c] - (y / z) * R[6 + c])) / z) as Vec3],
        ] as [number, Vec3][]) {
          const O = now[k].R;
          const byPoint = [0, 1, 2].map((c) => slope[0] * O[c] + slope[1] * O[3 + c] + slope[2] * O[6 + c]);
          const byGroup = k ? [...cross(arm, slope), ...slope] : [];
          for (let c = 0; c < 3; c++) {
            g[c] += weight * byPoint[c] * r;
            for (let d = 0; d < 3; d++) V[c * 3 + d] += weight * byPoint[c] * byPoint[d];
          }
          if (!k) continue;
          let block = blocks.get(k);
          if (!block) blocks.set(k, (block = new Float64Array(18)));
          const at = (k - 1) * 6;
          for (let c = 0; c < 6; c++) {
            b[at + c] -= weight * byGroup[c] * r;
            for (let d = 0; d < 6; d++) A[(at + c) * n + at + d] += weight * byGroup[c] * byGroup[d];
            for (let d = 0; d < 3; d++) block[c * 3 + d] += weight * byGroup[c] * byPoint[d];
          }
        }
      }
      for (let c = 0; c < 3; c++) V[c * 4] *= 1 + damping;
      const inverse = invert(V);
      back.push({ inverse, g, blocks });
      const Vg = turn(inverse, g);
      for (const [k, W] of blocks) {
        const at = (k - 1) * 6;
        for (let c = 0; c < 6; c++) {
          const row: Vec3 = [W[c * 3], W[c * 3 + 1], W[c * 3 + 2]];
          b[at + c] += dot(row, Vg);
          const WV = [0, 1, 2].map((d) => row[0] * inverse[d] + row[1] * inverse[3 + d] + row[2] * inverse[6 + d]) as Vec3;
          for (const [l, U] of blocks) for (let d = 0; d < 6; d++) A[(at + c) * n + (l - 1) * 6 + d] -= WV[0] * U[d * 3] + WV[1] * U[d * 3 + 1] + WV[2] * U[d * 3 + 2];
        }
      }
    });
    for (let c = 0; c < n; c++) A[c * n + c] = A[c * n + c] * (1 + damping) + 1e-6;
    const by = solveSystem(A, b);
    const nextMotions = now.map((motion, k) => (k ? nudged(motion, centres[k], by, (k - 1) * 6) : motion));
    const nextWhere = where.map((at, p) => {
      const { inverse, g, blocks } = back[p];
      const pull: Vec3 = [...g];
      for (const [k, W] of blocks) for (let c = 0; c < 6; c++) for (let d = 0; d < 3; d++) pull[d] += W[c * 3 + d] * by[(k - 1) * 6 + c];
      return subtract(at, turn(inverse, pull));
    });
    const next = total(nextMotions, nextWhere);
    if (!(next < cost)) {
      damping *= 10;
      continue;
    }
    const done = next > cost * 0.999;
    [now, where, cost, damping] = [nextMotions, nextWhere, next, damping / 5];
    if (done) break;
  }
  return bunchOf(pictures, new Map(groups.map((group, k) => [group, now[k]])), inRoom);
}

/** Squares up to a pixel, and straight on from there. */
const lossOf = (off: number) => (off < 1 ? (off * off) / 2 : off - 0.5);

function invert(V: ArrayLike<number>): Mat3 {
  const [a, b, c]: Vec3[] = [[V[0], V[1], V[2]], [V[3], V[4], V[5]], [V[6], V[7], V[8]]];
  const size = 1 / (dot(a, cross(b, c)) || Infinity);
  const [p, q, r] = [cross(b, c), cross(c, a), cross(a, b)];
  return [p[0], q[0], r[0], p[1], q[1], r[1], p[2], q[2], r[2]].map((v) => v * size);
}
