// Finds when the person turned the object. While it lies still, a spot on it
// must appear in the next picture exactly where the room's cameras say it can.
// Once it is turned, hardly any spot does.

import type { SolvedScan } from '../cameras/cameras';
import { spread } from '../joining/fit';
import { lookAlikes, type Features, type LookAlike, type ObjectFeatures } from '../cameras/features';
import { cornersOf, eyeOf, middleOf, planesApart, planesBetween, type Eye } from './planes';
import type { Outline } from '../shot';
import { chain, multiply, percentile, STILL, turn, undo, type Mat3, type Motion, type Vec3 } from '../vec';

export interface Sight extends Motion {
  /** Number of the picture in the scan. */
  picture: number;
  object: ObjectFeatures;
  room: Features;
  outline: Outline;
  /** A hand seems to touch the object. */
  hand: boolean;
}

/** A picture is compared with this many before it. */
const LOOK_BACK = 6;
/** Pixels off the line on which a spot must appear. */
const OFF = 3;
/**
 * The share of matches on their line, by how many degrees the camera turned
 * between the two pictures. Few spots are still in sight after a large turn, and
 * the rest match something that only looks alike. Six test scans of still
 * objects had 95% at 5 degrees, 84% at 18, 63% at 35, 40% at 50 and 16% beyond
 * 60, and the first real one about 10% less. A turned object has about 10%
 * whatever the angle, so far apart pictures say nothing about it.
 */
const stillShare = (degrees: number) => Math.max(TURNED_SHARE, 0.85 - 0.0125 * degrees);
const TURNED_SHARE = 0.1;
/** Likewise for the room's matches, when the camera is right and when it is wrong. */
const rightShare = (degrees: number) => Math.max(WRONG_SHARE, 0.96 - 0.007 * degrees);
const WRONG_SHARE = 0.5;
/** Many matches between two pictures are not independent, so together they may say this much at most. */
const LOUDEST = 15;
/** Without matches, a picture and the nearest one that fits it probably show the same position, unless a hand was there in between. */
const NO_HAND = 1.5;
const HAND = -6;
/** Its spots say this much, over all pictures nearby, when the object surely lies as in those. */
const SURELY_STILL = 30;
/** Its outline is compared with those of so many pictures before and after, and is whole when it is off by at most this many times as much as is usual. On a real cube it was at most 1.5, and 1.9 and 2.3 where a finger hid the tip of a key. */
const AROUND = 12;
const WHOLE = 1.7;
/** The spots of two pictures say this much, or more, when both surely show the object lying in the same way. */
const LINKED = 5;
/**
 * When more pictures than this seem to have a hand in them, that must be a mistake. Someone who held the phone still
 * and turned a cube bit by bit had one in 37 to 46% of them, in 33 runs of the same film.
 */
const MOST_HANDS = 0.5;
/**
 * The solver sometimes puts a camera in the wrong place, or fits two halves of
 * a scan together wrongly. The room shows it. One wrong camera is enough to
 * spoil the shape, because the object is cut to its outlines. A picture is
 * doubted when its matches with the two before it say this much against it.
 */
const ROOM_DISAGREES = -3;
const ROOM_LOOK_BACK = 2;
/** Room features tried per picture. They are many, and a share needs few. */
const ROOM_TRIES = 200;
/** Too few to make a shape from. */
export const SMALLEST = 5;

/**
 * Whether the object lay still can also be seen from its outlines. Whoever turns
 * it moves it a little as well. Of 100 pairs of groups from test scans, those of
 * one position had their planes at most 0.009 reaches apart, and others at least
 * 0.026. This says yes up to the first number. With ragged outlines, as on
 * chrome, it says yes up to so many times as much as they are off within one
 * group, though never beyond the second number. Turned objects were off by 14
 * times that or more, also in real scans, and chrome that nobody touched by up to 1.7. A chrome case that was set
 * upright and laid down again beside where it had been was off by 2.4 to 2.5. With 2.5 here, that passed for lying
 * still in 3 of 9 runs, 8 of them with a quarter of the pictures left out. With 2 it never did, and in one of 9 the
 * chrome that nobody touched came out as two positions.
 */
const STILL_APART = 0.012;
const RAGGED_APART = 0.045;
const TIMES = 2;
/** Outlines of something round say nothing when it is turned on the spot. Its print then says at most this for each two pictures; in the pairs of one position above, at least -6. */
const TURNED_ON_THE_SPOT = -8;
/** An outline this many times as far off as is usual in its group contradicts it, and one this far off, in reaches, always does. */
const RAGGED = 3;
const MOST_OFF = 0.045;
/** Planes that an outline is judged by. */
const ENOUGH = 8;
/** With fewer matches, the share that agrees says nothing. */
const FEW_MATCHES = 4;
/** Never less, so that many matches that all disagree still tell that something round was turned. */
const LEAST_TRUST = 0.35;
/** Pictures of a group whose outlines are compared. */
export const OUTLINES = 14;

/** What looks alike in two pictures, by their numbers in the scan. Undefined for two that were not compared. */
export type Compared = (kind: 'object' | 'room', a: number, b: number) => LookAlike[] | undefined;
const nothing: Compared = () => undefined;

/** Whether these two pictures are compared at all. */
export const nearInTime = (a: number, b: number) => Math.abs(a - b) <= LOOK_BACK;

/** Pictures are sorted several times with other cameras, and by the same matches each time. They are found by what the features look like, which stays when their places are refined. */
const compared = new WeakMap<Uint8Array, WeakMap<Uint8Array, LookAlike[]>>();
function compare(kind: 'object' | 'room', a: Features, b: Features): LookAlike[] {
  const known = compared.get(a.look) ?? new WeakMap<Uint8Array, LookAlike[]>();
  compared.set(a.look, known);
  const found = known.get(b.look) ?? (kind === 'room' ? lookAlikes(a, b, Math.ceil(b.n / ROOM_TRIES)) : lookAlikes(a, b));
  known.set(b.look, found);
  return found;
}

/**
 * Compares every picture with those before it, as findPositions does. That takes
 * a while and needs no cameras, so it is done before those are found. With
 * `only`, just the pairs that this picture is in.
 */
export function comparePictures(pictures: (Pick<Sight, 'object' | 'room'> | null)[], only?: number): Map<string, LookAlike[]> {
  const found = new Map<string, LookAlike[]>();
  pictures.forEach((later, b) => {
    for (let a = Math.max(0, b - LOOK_BACK); a < b; a++) {
      const earlier = pictures[a];
      if (!later || !earlier || (only !== undefined && a !== only && b !== only)) continue;
      found.set(`object ${a} ${b}`, compare('object', earlier.object, later.object));
      if (b - a <= ROOM_LOOK_BACK) found.set(`room ${a} ${b}`, compare('room', earlier.room, later.room));
    }
  });
  return found;
}

/** Groups of pictures that show the object lying in one way, in filming order. Pictures in between, with the object moving, are left out. */
export const findPositions = (sights: Sight[], lens: Seen, compared?: Compared): number[][] => largeOnes(stillGroups(sights, lens, compared));
export const largeOnes = (groups: number[][]) => groups.filter((group) => group.length >= SMALLEST);

/** Pictures with a hand on the object. */
export function handsOn(hands: boolean[]): boolean[] {
  const believe = hands.filter(Boolean).length <= hands.length * MOST_HANDS;
  return hands.map((hand) => believe && hand);
}

export type Seen = Omit<SolvedScan, 'cameras' | 'points'>;

/**
 * Of the pictures with a hand, those where the object may have been moved or
 * covered. Warm wood and the glow of something orange are taken for hands too,
 * in 12 of 67 pictures of a real cube that nobody touched. A hand that turns the
 * object changes what its spots do, and one that covers it changes the outline.
 */
export function realHands(sights: Sight[], { focal, width, height, lens }: Seen, compared = nothing): boolean[] {
  const hand = handsOn(sights.map((sight) => sight.hand));
  const rays = new Map<number, Vec3[]>();
  const raysOf = (i: number) => rays.get(i) ?? rays.set(i, straightRays(sights[i].object, focal, width, height, lens)).get(i)!;
  if (!hand.includes(true)) return hand;
  const eyes = sights.map((sight) => eyeIn(sight, { focal, width, height, lens }));
  /** How surely these two show the object lying in the same way, by its spots. */
  const clear = hand.flatMap((suspected, i) => (suspected ? [] : [i]));
  const said = new Map<string, number>();
  const says = (i: number, n: number) => {
    const [a, b] = [Math.min(n, i), Math.max(n, i)];
    const known = said.get(`${a} ${b}`);
    if (known !== undefined) return known;
    const alike = compared('object', sights[a].picture, sights[b].picture) ?? compare('object', sights[a].object, sights[b].object);
    const value = evidence(countAgreeing(sights[a], sights[b], alike, raysOf(a), raysOf(b), focal), Math.max(TURNED_SHARE, stillShare(degreesBetween(sights[a], sights[b]))), TURNED_SHARE);
    said.set(`${a} ${b}`, value);
    return value;
  };
  const offBy = (eye: Eye, others: Eye[]) => planesApart([eye], others, middleOf([eye, ...others])) ?? Infinity;
  /**
   * The clear pictures nearby that show the object lying as this one does, each by
   * way of others that look like it, clear or not. Next to pictures from after a
   * turn, 8 good ones of a cube seemed cut off.
   */
  const besides = (i: number) => {
    const found = new Set([i]);
    for (const a of found) {
      for (let n = Math.max(0, i - AROUND, a - LOOK_BACK); n <= Math.min(sights.length - 1, i + AROUND, a + LOOK_BACK); n++) if (!found.has(n) && says(a, n) > LINKED) found.add(n);
    }
    const linked = [...found].filter((n) => !hand[n]);
    // Where the phone moved fast, nothing may look like it. That is no sign of a turn.
    return (linked.length ? linked : clear.filter((n) => Math.abs(n - i) <= AROUND)).map((n) => eyes[n]);
  };
  let usual: number | undefined;
  const isWhole = (i: number) => {
    // Over the whole scan. Where a finger hid the tip of a key, the clear outlines nearby were ragged too.
    usual ??= percentile(clear.map((n) => offBy(eyes[n], clear.filter((other) => other !== n && Math.abs(other - n) <= AROUND).map((other) => eyes[other]))), 0.5);
    return offBy(eyes[i], besides(i)) <= Math.max(STILL_APART, Math.min(RAGGED_APART, WHOLE * usual));
  };
  return hand.map((suspected, i) => {
    if (!suspected) return false;
    let still = 0;
    for (let n = Math.max(0, i - LOOK_BACK); n <= Math.min(sights.length - 1, i + LOOK_BACK); n++) if (n !== i) still += says(i, n);
    return still < SURELY_STILL || !isWhole(i);
  });
}

export function eyeIn(sight: Sight, { focal, width, height, lens }: Seen): Eye {
  const { cutOff, ...corners } = cornersOf(sight.outline, width);
  return eyeOf(sight, STILL, { rays: straightRays(corners, focal, width, height, lens), cutOff });
}

/** The same with the small groups, down to single pictures. */
export function stillGroups(sights: Sight[], { focal, width, height, lens }: Seen, compared = nothing): number[][] {
  const rays = sights.map(({ object }) => straightRays(object, focal, width, height, lens));
  const roomRays = sights.map(({ room }) => straightRays(room, focal, width, height, lens));
  const alike = (kind: 'object' | 'room', j: number, i: number) => compared(kind, sights[j].picture, sights[i].picture) ?? compare(kind, sights[j][kind], sights[i][kind]);
  const roomAgrees = (i: number, j: number) => {
    const counted = countAgreeing(sights[j], sights[i], alike('room', j, i), roomRays[j], roomRays[i], focal);
    return evidence(counted, rightShare(degreesBetween(sights[i], sights[j])), WRONG_SHARE) > ROOM_DISAGREES;
  };
  const agreeing = (i: number, j: number) => countAgreeing(sights[j], sights[i], alike('object', j, i), rays[j], rays[i], focal);
  const hand = realHands(sights, { focal, width, height, lens }, compared);
  const near = sights.flatMap((_, i) => {
    let first = true;
    return Array.from({ length: Math.min(i, LOOK_BACK) }, (__, n) => i - 1 - n).filter((j) => !hand[i] && !hand[j]).map((j) => {
      const degrees = degreesBetween(sights[i], sights[j]);
      const roomDoubts = i - j <= ROOM_LOOK_BACK && !roomAgrees(i, j);
      const nearest = first && !roomDoubts;
      if (nearest) first = false;
      return { i, j, nearest, degrees, roomDoubts, counted: agreeing(i, j) };
    });
  });
  const trust = trustIn(near.filter(({ nearest }) => nearest));
  /** How strongly two pictures show the same position, by their numbers. Below zero: another one. */
  const says = sights.map(() => new Map<number, number>());
  for (const { i, j, nearest, degrees, roomDoubts, counted } of near) {
    let value = -LOUDEST;
    if (!roomDoubts) {
      value = Math.max(-LOUDEST, Math.min(LOUDEST, evidence(counted, Math.max(TURNED_SHARE, trust * stillShare(degrees)), TURNED_SHARE)));
      if (hand.slice(j + 1, i).includes(true)) value += HAND;
      else if (nearest && i - j <= ROOM_LOOK_BACK) value += NO_HAND;
    }
    says[i].set(j, value);
    says[j].set(i, value);
  }
  const eyes = sights.map((sight) => eyeIn(sight, { focal, width, height, lens }));
  const groups = gather(sights.flatMap((_, i) => (hand[i] ? [] : [i])), says).flatMap((group) => sortedByOutlines(group, eyes, says));
  return joinByOutlines(groups, eyes, (a, b) => {
    const said = a.flatMap((i) => b.flatMap((j) => says[i].get(j) ?? []));
    return said.reduce((sum, value) => sum + value, 0) < TURNED_ON_THE_SPOT * said.length;
  }).sort((a, b) => a[0] - b[0]);
}

/**
 * How far the spots on this object can be trusted, from 0 to 1. Reflections in
 * chrome and glass slide over it although it lies still. Whoever turns an
 * object does that a few times, so most pictures and the one before them show
 * it lying the same, and what their spots do is what this object's spots do.
 */
function trustIn(neighbours: { degrees: number; counted: Agreeing }[]): number {
  const shares = neighbours.flatMap(({ degrees, counted: { matches, agreeing } }) => (matches >= FEW_MATCHES ? [agreeing / matches / stillShare(degrees)] : []));
  return shares.length < SMALLEST ? 1 : Math.max(LEAST_TRUST, Math.min(1, percentile(shares, 0.5)));
}

/** Joins whatever is most surely the same, until only contradictions are left. */
function gather(pictures: number[], says: Map<number, number>[]): number[][] {
  const groups = pictures.map((i) => [i]);
  for (;;) {
    let best = { value: 0, a: -1, b: -1 };
    for (let a = 0; a < groups.length; a++) {
      for (let b = a + 1; b < groups.length; b++) {
        let value = 0;
        for (const i of groups[a]) for (const j of groups[b]) value += says[i].get(j) ?? 0;
        if (value > best.value) best = { value, a, b };
      }
    }
    if (best.a < 0) return groups;
    groups[best.a] = [...groups[best.a], ...groups[best.b]].sort((p, q) => p - q);
    groups.splice(best.b, 1);
  }
}

/**
 * Takes out the pictures whose outline contradicts the rest of the group, and
 * gathers those again by themselves. Someone who turns an object over and
 * films the other side for a moment leaves too few spots to tell. In 32 test
 * scans the outline of such a picture was off by 0.01 to 0.33 reaches from the
 * others, mostly by more than 0.05, and those of one position by up to 0.005.
 * Real outlines are off by 0.004 to 0.015.
 */
function sortedByOutlines(group: number[], eyes: Eye[], says: Map<number, number>[]): number[][] {
  const { fitting, contradicted } = byOutlines(group, eyes);
  if (!contradicted.length) return [group];
  return [fitting, ...gather(contradicted, says).flatMap((part) => sortedByOutlines(part, eyes, says))];
}

function byOutlines(group: number[], eyes: Eye[]): { fitting: number[]; contradicted: number[] } {
  const own = group.map((i) => eyes[i]);
  const off = planesBetween(own, middleOf(own));
  let left = group.map((_, k) => k);
  for (;;) {
    const each = left.map((k) => {
      const all = left.flatMap((other) => off[k][other]);
      return all.length < ENOUGH ? 0 : percentile(all, 0.5);
    });
    const worst = each.indexOf(Math.max(...each));
    if (left.length < SMALLEST || each[worst] < Math.min(MOST_OFF, Math.max(STILL_APART, RAGGED * percentile(each, 0.5)))) break;
    left = left.filter((_, n) => n !== worst);
  }
  return { fitting: left.map((k) => group[k]), contradicted: group.filter((_, k) => !left.includes(k)) };
}

/**
 * With few details on the object, or pictures a little blurred, hardly any match
 * is right, and pictures of one position end up in several groups. In a film
 * around a cube that was never touched that was one picture in six.
 */
function joinByOutlines(groups: number[][], eyes: Eye[], turned: (a: number[], b: number[]) => boolean): number[][] {
  if (groups.length < 2) return groups;
  const some = (group: number[]) => spread(group.length, OUTLINES).map((i) => eyes[group[i]]);
  const within = (group: number[]) => {
    const own = some(group);
    return (own.length >= SMALLEST && planesApart(own, own, middleOf(own))) || 0;
  };
  const apart = (a: number[], b: number[]) => {
    if (Math.max(a.length, b.length) < SMALLEST) return Infinity;
    const [p, q] = [some(a), some(b)];
    const off = planesApart(p, q, middleOf([...p, ...q])) ?? Infinity;
    return off < Math.max(STILL_APART, Math.min(RAGGED_APART, TIMES * Math.max(within(a), within(b)))) && !turned(a, b) ? off : Infinity;
  };
  const pairs = groups.flatMap((a, i) => groups.slice(i + 1).map((b) => ({ a, b, off: apart(a, b) })));
  for (;;) {
    const best = pairs.reduce((least, pair) => (pair.off < least.off ? pair : least), { off: Infinity } as (typeof pairs)[number]);
    if (best.off === Infinity) return groups;
    const both = [...best.a, ...best.b].sort((p, q) => p - q);
    groups = groups.filter((group) => group !== best.a && group !== best.b);
    pairs.splice(0, pairs.length, ...pairs.filter(({ a, b }) => groups.includes(a) && groups.includes(b)), ...groups.map((a) => ({ a, b: both, off: apart(a, both) })));
    groups.push(both);
  }
}

/** Degrees between the directions in which two cameras look. */
function degreesBetween({ R: p }: Motion, { R: q }: Motion): number {
  return (Math.acos(Math.max(-1, Math.min(1, p[6] * q[6] + p[7] * q[7] + p[8] * q[8]))) * 180) / Math.PI;
}

/** How much more likely these matches are when the share that agrees should be `yes` than when it should be `no`, as a logarithm. */
const evidence = ({ matches, agreeing }: Agreeing, yes: number, no: number) => agreeing * Math.log(yes / no) + (matches - agreeing) * Math.log((1 - yes) / (1 - no));

interface Agreeing {
  matches: number;
  agreeing: number;
}

function countAgreeing(a: Motion, b: Motion, pairs: LookAlike[], raysA: Vec3[], raysB: Vec3[], focal: number): Agreeing {
  const E = lineBetween(a, b);
  let agreeing = 0;
  for (const pair of pairs) if (Math.abs(offLine(E, raysA[pair.a], raysB[pair.b])) * focal < OFF) agreeing++;
  return { matches: pairs.length, agreeing };
}

/** What offLine needs to know about two cameras (the essential matrix). */
export function lineBetween(a: Motion, b: Motion): Mat3 {
  const { R, t } = chain(b, undo(a));
  return multiply([0, -t[2], t[1], t[2], 0, -t[0], -t[1], t[0], 0], R);
}

/** How far a spot is from the line on which it must lie (Sampson's distance), as a share of the focal length. */
export function offLine(E: Mat3, x: Vec3, y: Vec3): number {
  const ex = turn(E, x);
  const ey0 = E[0] * y[0] + E[3] * y[1] + E[6] * y[2];
  const ey1 = E[1] * y[0] + E[4] * y[1] + E[7] * y[2];
  return (y[0] * ex[0] + y[1] * ex[1] + y[2] * ex[2]) / Math.sqrt(ex[0] ** 2 + ex[1] ** 2 + ey0 ** 2 + ey1 ** 2);
}

/** Directions from the camera with z = 1, with the lens distortion taken out. */
export function straightRays({ n, x, y }: Pick<Features, 'n' | 'x' | 'y'>, focal: number, width: number, height: number, { k1, k2 }: SolvedScan['lens']): Vec3[] {
  return Array.from({ length: n }, (_, i) => {
    const [u, v] = [(x[i] - width / 2) / focal, (y[i] - height / 2) / focal];
    let [a, b] = [u, v];
    for (let round = 0; round < 4; round++) {
      const r2 = a * a + b * b;
      const bend = 1 + k1 * r2 + k2 * r2 * r2;
      [a, b] = [u / bend, v / bend];
    }
    return [a, b, 1];
  });
}
