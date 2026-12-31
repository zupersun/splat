// The object may seem to have been turned although nobody touched it. Where the
// phone moved fast, little of the room shows on both sides, and that little does
// not say exactly how the cameras after the gap stand to those before it: half a
// degree and 2% in size are enough to put the object 6% of its size aside. Or
// the solver went across at the wrong place, and everything after it is tens of
// degrees off. Either way the cameras on each side are right among themselves.
// So here one side is moved as a whole, as if on a hinge, to where the outlines
// of the object fit together and the room agrees as well as before or better.
// When the object really was turned there is no such place: the room holds the
// cameras, and what fits the outlines contradicts hundreds of its matches.

import type { SolvedScan } from './cameras';
import { spread, type Middle } from './fit';
import type { PictureFeatures } from './features';
import { learnPoints, placeBy, toKnown, type Pair, type Point } from './mend';
import { middleOf, planesOff, type Eye } from './planes';
import { eyeIn, largeOnes, lineBetween, offLine, OUTLINES, straightRays, type Sight } from './positions';
import { add, dot, length, multiply, normalize, positionOf, scale, solveSystem, STILL, subtract, transpose, turn, turnAround, type Mat3, type Motion, type Vec3 } from './vec';

/** How cameras are moved: turned and made larger about the middle of the object, then slid. */
interface Swing {
  R: Mat3;
  grow: number;
  slide: Vec3;
}
const NONE: Swing = { R: STILL.R, grow: 1, slide: [0, 0, 0] };
/** Three to turn, three to slide, one for the size. */
const WAYS = 7;

/** Pixels off its line within which a match agrees, as everywhere. */
const OFF = 3;
/** With fewer the room says nothing, and what fits the outlines may be a turn. Places with 12 to 16 were wrong, those with 24 or more right, see mend.ts. */
const FEWEST = 24;
/** With so many the room holds the cameras, and looking for another place only takes time. Between the positions of nine real scans with turns there were 3182 or more, across gaps 1235 at most. */
const FIRM = 2000;
/** The share of those that agreed before, or in another place, that must agree. */
const AS_GOOD = 0.99;
/** One side is at most so many times as large as it seemed, unless the object has the same size from both by as much. Smaller and smaller, with all cameras in nearly one spot, it would fit any outline. But the solver may have made one side eight times too small. */
const LARGER = 1.5;
/** Matches across that are looked at. More say the same. */
const MOST = 400;
/** What planes are usually off, in reaches, and matches, in pixels. */
const [PLANES, PIXELS] = [0.01, 1];
/** Beyond so many times as much, it is likely a mistake. */
const RAGGED = 3;
/** By outlines alone first, from far to near, then by both. */
const [ALONE, BOTH] = [[5, 5, 3, 3, 2, 1.5, 1, 1], 12];
const [STEP, LARGEST] = [1e-4, 0.2];

/** A match between a camera that stays and one that is moved. */
interface Across {
  stays: Motion;
  moves: Motion;
  from: Vec3;
  to: Vec3;
}

/** A pair, and how many of its matches agree with the cameras. */
type Held = Pair & { fit: number };
interface Room {
  held: Held[];
  /** Of every feature of the room, per picture. */
  rays: Vec3[][];
}

function roomIn({ cameras, focal, width, height, lens }: SolvedScan, sure: Pair[], features: (PictureFeatures | null)[]): Room {
  const camera = new Map(cameras.map((one) => [one.picture, one]));
  const rays = features.map((one, i) => (one && camera.has(i) ? straightRays(one.room, focal, width, height, lens) : []));
  const held = sure.filter(({ a, b }) => camera.has(a) && camera.has(b)).map((pair) => {
    const E = lineBetween(camera.get(pair.a)!, camera.get(pair.b)!);
    let fit = 0;
    for (let k = 0; k < pair.agreeing.length; k += 2) if (Math.abs(offLine(E, rays[pair.a][pair.agreeing[k]], rays[pair.b][pair.agreeing[k + 1]])) * focal < OFF) fit++;
    return { ...pair, fit };
  });
  return { held, rays };
}

/**
 * The cameras with one of two groups of pictures moved, and all that go with it.
 * Null when the room does not allow a place that is better by the outlines, or
 * knows too little to say. Whether the object lies the same way in both is not
 * decided here: the positions have to be found again.
 */
export function swing(solved: SolvedScan, sights: Sight[], [stay, go]: [number[], number[]], { held, rays }: Room): SolvedScan | null {
  const { focal } = solved;
  const camera = new Map(solved.cameras.map((one) => [one.picture, one]));
  const goes = sidesOf([stay, go].map((group) => group.map((i) => sights[i].picture)), held);
  const between = held.filter(({ a, b }) => goes.has(a) && goes.has(b) && goes.get(a) !== goes.get(b));
  const count = between.reduce((sum, { agreeing }) => sum + agreeing.length / 2, 0);
  if (count < FEWEST || count > FIRM) return null;
  const all = between.flatMap(({ a, b, agreeing }): Across[] => {
    const turned = goes.get(a)!;
    const [first, second] = turned ? [b, a] : [a, b];
    return Array.from({ length: agreeing.length / 2 }, (_, k) => ({
      stays: camera.get(first)!,
      moves: camera.get(second)!,
      from: rays[first][agreeing[k * 2 + (turned ? 1 : 0)]],
      to: rays[second][agreeing[k * 2 + (turned ? 0 : 1)]],
    }));
  });
  const across = spread(all.length, MOST).map((i) => all[i]);
  const eyes = [stay, go].map((group) => spread(group.length, OUTLINES).map((i) => eyeIn(sights[group[i]], solved)));
  const middle = middleOf(eyes[0]);
  const roomOff = (by: Swing) => {
    const lines = new Map<Motion, Map<Motion, Mat3>>();
    return across.map(({ stays: a, moves: b, from, to }) => {
      const own = lines.get(b) ?? lines.set(b, new Map()).get(b)!;
      if (!own.has(a)) own.set(a, lineBetween(a, moved(b, by, middle.centre)));
      return offLine(own.get(a)!, from, to) * focal;
    });
  };
  const agreeing = (by: Swing) => roomOff(by).filter((off) => Math.abs(off) < OFF).length;
  const outlinesOff = (by: Swing) => {
    const swung = eyes[1].map((eye) => movedEye(eye, by, middle.centre));
    return eyes[0].flatMap((eye) => swung.flatMap((other): (number | null)[] => planesOff(eye, other, middle) ?? [null, null]));
  };
  const improve = (by: Swing, usual: number, withRoom: boolean) => step(by, middle, [
    { off: outlinesOff, usual: usual * PLANES },
    ...(withRoom ? [{ off: roomOff, usual: PIXELS }] : []),
  ]);
  const own = middleOf(eyes[1]);
  const before = agreeing(NONE);
  // From where it is, and from where the outlines or the room alone would have it: after a wrong turn both together pull towards nothing.
  const starts = [NONE, ALONE.reduce((by, usual) => improve(by, usual, false), NONE), ...byRoom(solved, { held, rays }, goes, middle.centre, own.centre)];
  const ways = starts.map((start) => {
    let by = start;
    for (let n = 0; n < BOTH; n++) by = improve(by, 1, true);
    const planes = outlinesOff(by).flatMap((off) => (off === null ? [] : [Math.min(RAGGED * PLANES, Math.abs(off))]));
    return { by, agree: agreeing(by), apart: planes.reduce((sum, off) => sum + off, 0) / (planes.length || 1) };
  }).filter(({ by: { grow } }) => [grow, (own.reach * grow) / middle.reach].some((size) => Math.max(size, 1 / size) < LARGER));
  const least = Math.max(FEWEST, AS_GOOD * Math.max(before, ...ways.map(({ agree }) => agree)));
  const right = ways.filter(({ agree }) => agree >= least);
  if (!right.length) return null;
  const { by } = right.reduce((best, way) => (way.apart < best.apart ? way : best));
  return { ...solved, cameras: solved.cameras.map((one) => (goes.get(one.picture) ? { ...one, ...moved(one, by, middle.centre) } : one)) };
}

/**
 * How one side has to be moved by the room alone. The picture that shows most of
 * the other side has its place there. That leaves open how large the side that
 * goes is, seen from it: so that the middle of the object is as far away.
 */
function byRoom({ cameras, focal }: SolvedScan, { held, rays }: Room, goes: Map<number, boolean>, centre: Vec3, movingCentre: Vec3): Swing[] {
  const camera = new Map(cameras.map((one) => [one.picture, one]));
  const seen = [true, false].flatMap((along) => {
    const others = new Map([...camera].filter(([i]) => goes.get(i) === !along));
    const known = rays.map(() => new Map<number, Point>());
    for (const pair of held) learnPoints(pair, others, rays, focal, known);
    return [...goes].filter(([, side]) => side === along).map(([picture]) => ({
      picture,
      along,
      matches: held.flatMap(({ a, b, agreeing }) => {
        if (b === picture && others.has(a)) return toKnown(agreeing, 0, rays[b], known[a]);
        return a === picture && others.has(b) ? toKnown(agreeing, 1, rays[a], known[b]) : [];
      }),
    }));
  });
  const { picture, along, matches } = seen.reduce((most, one) => (one.matches.length > most.matches.length ? one : most));
  const found = placeBy(matches, focal, picture)?.motion;
  if (!found) return [];
  // The same camera, among those that go and among those that stay.
  const [from, to] = along ? [camera.get(picture)!, found] : [found, camera.get(picture)!];
  const R = multiply(transpose(to.R), from.R);
  const out = turn(R, subtract(movingCentre, positionOf(from)));
  const grow = dot(out, subtract(centre, positionOf(to))) / dot(out, out);
  if (!(grow > 0)) return [];
  return [{ R, grow, slide: subtract(subtract(positionOf(to), centre), scale(turn(R, subtract(positionOf(from), centre)), grow)) }];
}

/**
 * Whether each picture goes along. One in neither group is on the side whose
 * matches agree more with its camera, the surest first. Where the film comes
 * back round, such pictures may be all that shows both sides.
 */
function sidesOf([stay, go]: number[][], held: Held[]): Map<number, boolean> {
  const goes = new Map([...stay.map((i) => [i, false] as const), ...go.map((i) => [i, true] as const)]);
  /** For those without a side: matches with what goes, and with what stays. */
  const pull = new Map<number, [number, number]>();
  const tell = (one: number, other: number, fit: number) => {
    if (goes.has(one) || !goes.has(other)) return;
    const [along, back] = pull.get(one) ?? [0, 0];
    pull.set(one, goes.get(other) ? [along + fit, back] : [along, back + fit]);
  };
  for (const { a, b, fit } of held) {
    tell(a, b, fit);
    tell(b, a, fit);
  }
  while (pull.size) {
    const [next, [along, back]] = [...pull].reduce((best, one) => (Math.max(...one[1]) > Math.max(...best[1]) ? one : best));
    pull.delete(next);
    goes.set(next, along > back);
    for (const { a, b, fit } of held) {
      if (a === next) tell(b, a, fit);
      if (b === next) tell(a, b, fit);
    }
  }
  return goes;
}

const place = (at: Vec3, { R, grow, slide }: Swing, centre: Vec3) => add(add(centre, scale(turn(R, subtract(at, centre)), grow)), slide);

function moved(camera: Motion, by: Swing, centre: Vec3): Motion {
  const R = multiply(camera.R, transpose(by.R));
  return { R, t: scale(turn(R, place(positionOf(camera), by, centre)), -1) };
}

const movedEye = (eye: Eye, by: Swing, centre: Vec3): Eye => ({ ...eye, from: place(eye.from, by, centre), rays: eye.rays.map((ray) => turn(by.R, ray)) });

/** One step towards where all of these are least off. Each kind counts as much as the others, however many there are of it. */
function step(by: Swing, { reach }: Middle, kinds: { off: (by: Swing) => (number | null)[]; usual: number }[]): Swing {
  const change = (d: ArrayLike<number>): Swing => {
    const about: Vec3 = [d[0], d[1], d[2]];
    return { R: multiply(turnAround(normalize(about), length(about)), by.R), grow: by.grow * (1 + d[6]), slide: add(by.slide, scale([d[3], d[4], d[5]], reach)) };
  };
  const nearby = Array.from({ length: WAYS }, (_, way) => change(Array.from({ length: WAYS }, (__, k) => (k === way ? STEP : 0))));
  const [A, g] = [new Float64Array(WAYS * WAYS), new Float64Array(WAYS)];
  for (const { off, usual } of kinds) {
    const now = off(by);
    const next = nearby.map(off);
    now.forEach((value, n) => {
      if (value === null) return;
      const weight = 1 / (1 + (value / usual / RAGGED) ** 2) ** 2 / now.length;
      const slopes = next.map((there) => ((there[n] ?? value) - value) / STEP / usual);
      for (let p = 0; p < WAYS; p++) {
        g[p] -= (weight * slopes[p] * value) / usual;
        for (let q = 0; q < WAYS; q++) A[p * WAYS + q] += weight * slopes[p] * slopes[q];
      }
    });
  }
  for (let p = 0; p < WAYS; p++) A[p * (WAYS + 1)] = A[p * (WAYS + 1)] * 1.001 + 1e-9;
  return change(solveSystem(A, g).map((v) => Math.max(-LARGEST, Math.min(LARGEST, v))));
}

/** A position is still whole when this share of its pictures is together. */
const WHOLE = 0.8;

export interface Lying {
  solved: SolvedScan;
  sights: Sight[];
  /** As stillGroups gives them, for these cameras. */
  groups: number[][];
}

/** Moves cameras for as long as that shows two positions to be one, by `find`, and the largest position grows. Gives back the same when it never does. */
export function withoutHinges(lying: Lying, sure: Pair[], features: (PictureFeatures | null)[], find: (sights: Sight[], solved: SolvedScan) => number[][], log: (line: string) => void = () => {}): Lying {
  const { solved, sights, groups } = lying;
  const bySize = largeOnes(groups).sort((a, b) => b.length - a.length);
  if (bySize.length < 2) return lying;
  const room = roomIn(solved, sure, features);
  const named = (group: number[]) => `${sights[group[0]].picture}-${sights[group.at(-1)!].picture}`;
  for (const [i, stay] of bySize.entries()) {
    for (const go of bySize.slice(i + 1)) {
      const swung = swing(solved, sights, [stay, go], room);
      if (!swung) continue;
      const camera = new Map(swung.cameras.map((one) => [one.picture, one]));
      const next = sights.map((sight) => ({ ...sight, ...camera.get(sight.picture)! }));
      const found = find(next, swung);
      const together = found.some((group) => [stay, go].every((some) => some.filter((n) => group.includes(n)).length >= some.length * WHOLE));
      // Of a scan in four pieces, two small ones went together and were left out as one, where before one of them had been of use by itself.
      if (!together || !found.some((group) => group.length > bySize[0].length)) continue;
      log(`${named(go)} was only seen from elsewhere than it seemed, and lies as in ${named(stay)}`);
      return withoutHinges({ solved: swung, sights: next, groups: found }, sure, features, find, log);
    }
  }
  return lying;
}
