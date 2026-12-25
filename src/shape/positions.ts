// Finds when the person turned the object. While it lies still, a spot on it
// must appear in the next picture exactly where the room's cameras say it can.
// Once it is turned, hardly any spot does.

import type { SolvedScan } from './cameras';
import { spread } from './fit';
import { lookAlikes, type Features, type LookAlike, type ObjectFeatures } from './features';
import { cornersOf, eyeOf, middleOf, planesApart, type Eye } from './planes';
import type { Outline } from './shot';
import { chain, multiply, STILL, turn, undo, type Mat3, type Motion, type Vec3 } from './vec';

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
const [NO_HAND, HAND] = [1.5, -6];
/** When more pictures than this seem to have a hand in them, that must be a mistake. */
const MOST_HANDS = 0.4;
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
 * 0.026. This says yes up to the first number, or for ragged outlines as much as
 * they are off within one group, up to the second.
 */
const [STILL_APART, RAGGED_APART] = [0.012, 0.018];
/** Outlines of something round say nothing when it is turned on the spot. Its print then says at most this for each two pictures; in the pairs of one position above, at least -6. */
const TURNED_ON_THE_SPOT = -8;
/** Pictures of a group whose outlines are compared. */
const OUTLINES = 14;

/** What looks alike in two pictures, by their numbers in the scan. Undefined for two that were not compared. */
export type Compared = (kind: 'object' | 'room', a: number, b: number) => LookAlike[] | undefined;
const nothing: Compared = () => undefined;

/** Whether these two pictures are compared at all. */
export const nearInTime = (a: number, b: number) => Math.abs(a - b) <= LOOK_BACK;

const compare = (kind: 'object' | 'room', a: Features, b: Features) => (kind === 'room' ? lookAlikes(a, b, Math.ceil(b.n / ROOM_TRIES)) : lookAlikes(a, b));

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
export const findPositions = (sights: Sight[], lens: Seen, compared?: Compared): number[][] => stillGroups(sights, lens, compared).filter((group) => group.length >= SMALLEST);

/** Pictures with a hand on the object. */
export function handsOn(hands: boolean[]): boolean[] {
  const believe = hands.filter(Boolean).length <= hands.length * MOST_HANDS;
  return hands.map((hand) => believe && hand);
}

type Seen = Omit<SolvedScan, 'cameras' | 'points'>;

/** The same with the small groups, down to single pictures. */
export function stillGroups(sights: Sight[], { focal, width, height, lens }: Seen, compared = nothing): number[][] {
  const hand = handsOn(sights.map((s) => s.hand));
  const rays = sights.map(({ object }) => straightRays(object, focal, width, height, lens));
  const roomRays = sights.map(({ room }) => straightRays(room, focal, width, height, lens));
  const alike = (kind: 'object' | 'room', j: number, i: number) => compared(kind, sights[j].picture, sights[i].picture) ?? compare(kind, sights[j][kind], sights[i][kind]);
  const roomAgrees = (i: number, j: number) => {
    const counted = countAgreeing(sights[j], sights[i], alike('room', j, i), roomRays[j], roomRays[i], focal);
    return evidence(counted, rightShare(degreesBetween(sights[i], sights[j])), WRONG_SHARE) > ROOM_DISAGREES;
  };
  /** How strongly two pictures show the same position, by their numbers. Below zero: another one. */
  const says = sights.map(() => new Map<number, number>());
  for (let i = 0; i < sights.length; i++) {
    let nearest = true;
    for (let j = i - 1; j >= Math.max(0, i - LOOK_BACK); j--) {
      if (hand[i] || hand[j]) continue;
      if (i - j <= ROOM_LOOK_BACK && !roomAgrees(i, j)) {
        says[i].set(j, -LOUDEST);
        says[j].set(i, -LOUDEST);
        continue;
      }
      const counted = countAgreeing(sights[j], sights[i], alike('object', j, i), rays[j], rays[i], focal);
      const all = evidence(counted, stillShare(degreesBetween(sights[i], sights[j])), TURNED_SHARE);
      let value = Math.max(-LOUDEST, Math.min(LOUDEST, all));
      const between = hand.slice(j + 1, i);
      if (between.includes(true)) value += HAND;
      else if (nearest && i - j <= ROOM_LOOK_BACK) value += NO_HAND;
      nearest = false;
      says[i].set(j, value);
      says[j].set(i, value);
    }
  }
  // Join whatever is most surely the same, until only contradictions are left.
  const groups = sights.map((_, i) => [i]).filter(([i]) => !hand[i]);
  for (;;) {
    let best = { value: 0, a: -1, b: -1 };
    for (let a = 0; a < groups.length; a++) {
      for (let b = a + 1; b < groups.length; b++) {
        let value = 0;
        for (const i of groups[a]) for (const j of groups[b]) value += says[i].get(j) ?? 0;
        if (value > best.value) best = { value, a, b };
      }
    }
    if (best.a < 0) break;
    groups[best.a] = [...groups[best.a], ...groups[best.b]].sort((p, q) => p - q);
    groups.splice(best.b, 1);
  }
  return joinByOutlines(groups, sights, { focal, width, height, lens }, (a, b) => {
    const said = a.flatMap((i) => b.flatMap((j) => says[i].get(j) ?? []));
    return said.reduce((sum, value) => sum + value, 0) < TURNED_ON_THE_SPOT * said.length;
  }).sort((a, b) => a[0] - b[0]);
}

/**
 * With few details on the object, or pictures a little blurred, hardly any match
 * is right, and pictures of one position end up in several groups. In a film
 * around a cube that was never touched that was one picture in six.
 */
function joinByOutlines(groups: number[][], sights: Sight[], { focal, width, height, lens }: Seen, turned: (a: number[], b: number[]) => boolean): number[][] {
  if (groups.length < 2) return groups;
  const eyes = sights.map((sight): Eye => {
    const { cutOff, ...corners } = cornersOf(sight.outline, width);
    return eyeOf(sight, STILL, { rays: straightRays(corners, focal, width, height, lens), cutOff });
  });
  const some = (group: number[]) => spread(group.length, OUTLINES).map((i) => eyes[group[i]]);
  const within = (group: number[]) => {
    const own = some(group);
    return (own.length >= SMALLEST && planesApart(own, own, middleOf(own))) || 0;
  };
  const apart = (a: number[], b: number[]) => {
    if (Math.max(a.length, b.length) < SMALLEST) return Infinity;
    const [p, q] = [some(a), some(b)];
    const off = planesApart(p, q, middleOf([...p, ...q])) ?? Infinity;
    return off < Math.max(STILL_APART, Math.min(RAGGED_APART, Math.max(within(a), within(b)))) && !turned(a, b) ? off : Infinity;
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
