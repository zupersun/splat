// Puts right what the solver got wrong. It adds one picture after the other,
// and one that it put in the wrong place takes those after it along. What two
// pictures show together tells: nearly all their matches agree with cameras that
// are right. The others are placed again here, as are the pictures that the
// solver left out, each from points that the right ones see.

import { bundleAdjust, type Problem } from './adjust';
import { PHONE_LENS, type RoomPairs, type SolvedPicture, type SolvedScan } from './cameras';
import type { PictureFeatures } from './features';
import { believable, FEWEST_LIKELY, partsOf } from './links';
import { FEWEST, pairToCheck } from './pairCheck';
import { lineBetween, offLine, straightRays } from '../positions/positions';
import { standsFor } from './threePoints';
import { add, cross, dice, dot, length, move, multiply, nearestTo, normalize, percentile, positionOf, scale, solveSystem, subtract, transpose, turn, turnAround, type Motion, type Vec3 } from '../vec';

/** Share of a pair's matches that agree with its cameras, for the middle one of a camera's pairs. In 14 scans right cameras had 0.92 or more, except one with 0.69, and wrong ones 0 to 0.89. */
const RIGHT = 0.9;
/** Pixels a match may be off. */
const OFF = 3;
/** Pixels a known point may be off when a picture is placed by it. */
const POINT_OFF = 4;
/** Matches with known points that must agree with a new place, and which share of them. Places with 12 to 16 were wrong, those with 24 or more right. */
const FEWEST_POINTS = 20;
const SHARE = 0.3;
/** From so many on, and with this share, a place is taken without waiting for a better one. In a real scan that was filmed on, the 32 new ones had 387 or more and a share of 0.74 or more. */
const PLENTY_OF_POINTS = 100;
const CLEAR_SHARE = 0.6;
/** Cameras put right by which the solver was led astray altogether. For fewer, adjusting all again made computer-made scans worse. */
const LED_ASTRAY = 5;
/** The cameras stay as the solver had them only when more matches agree by this. In 24 scans it was 1.005 where the solver was right after all, and 1.0001 at most by luck. */
const BY_CHANCE = 1.001;
/** Pixels a sighting may be off when everything is adjusted. */
const STILL_FITS = 12;
/** A camera that was put right can show that one it agreed with before is wrong too. */
const ROUNDS = 3;
const TRIES = 1000;
/** Views of a point nearer together than this many degrees do not tell how far away it is. */
const WIDE_ENOUGH = 2;

/** Two pictures and the matches that one motion of the camera explains. */
export interface Pair {
  a: number;
  b: number;
  /** Numbers of features: one of `a`, one of `b`, and so on. */
  agreeing: number[];
  /** How many matches they are of. */
  of: number;
}
/** A point in the room, and how far apart the two views were that it is known from (the cosine). */
export interface Point {
  at: Vec3;
  apart: number;
}
interface Match {
  feature: number;
  at: Vec3;
  ray: Vec3;
}

/** Cameras that contradict the others are placed again or left out. Pictures without a camera get one if that is possible. `areFew`: many never had a chance to get one, and are adjusted together with the others. Without that, the edges of a real cube came out wavy. */
export async function mendCameras(found: SolvedScan, features: (PictureFeatures | null)[], pairs: RoomPairs, log: (line: string) => void = () => {}, areFew = false): Promise<SolvedScan> {
  const started = performance.now();
  const { focal, width, height, lens } = found;
  const cameras = new Map(found.cameras.map((camera) => [camera.picture, camera]));
  const pictures = features.flatMap((f, i) => (f ? [i] : []));
  const every = everyTwo(pictures);
  const matches = await pairs.match(every);
  const rays = features.map((f) => (f ? straightRays(f.room, focal, width, height, lens) : []));
  const sure = await surePairs(every, matches, features, pairs);
  const parts = partsOf(sure.map(({ a, b, agreeing, of }) => ({ a, b, agreeing: agreeing.length / 2, matches: of })));
  const solved = parts.length > 1 ? { ...found, parts } : found;
  const mended = { wrong: new Map<number, SolvedPicture>(), placed: new Map<number, string>() };
  const left = new Set(pictures.filter((i) => !cameras.has(i)));
  for (let round = 0; round < ROUNDS; round++) {
    const wrong = takeOutWrong(cameras, sure, rays, focal);
    for (const camera of wrong) {
      left.add(camera.picture);
      if (!mended.wrong.has(camera.picture)) mended.wrong.set(camera.picture, camera);
    }
    if (!left.size || cameras.size < 2 || (round && !wrong.length)) break;
    const matchesWith = (picture: number, known: Map<number, Point>[]) => every.flatMap(([a, b], k) => (a === picture && cameras.has(b) ? toKnown(matches[k], 1, rays[a], known[b]) : b === picture && cameras.has(a) ? toKnown(matches[k], 0, rays[b], known[a]) : []));
    placeLeft(left, cameras, sure, rays, focal, matchesWith, mended.placed, areFew);
    for (const camera of mended.wrong.values()) {
      if (cameras.has(camera.picture)) continue;
      const own = sharesOf(sure.filter(({ a, b }) => a === camera.picture || b === camera.picture), new Map([...cameras, [camera.picture, camera]]), rays, focal);
      if (!own.length || percentile(own.map(({ share }) => share), 0.5) < RIGHT) continue;
      cameras.set(camera.picture, camera);
      left.delete(camera.picture);
    }
  }
  if (!mended.wrong.size && !mended.placed.size) return solved;
  for (const i of left) mended.placed.delete(i);
  const again = [...mended.wrong.keys()].filter((i) => mended.placed.has(i)).length;
  const list = (numbers: Iterable<number>) => [...numbers].sort((a, b) => a - b).join(', ') || 'none';
  log(`mended in ${((performance.now() - started) / 1000).toFixed(1)}: ${list(mended.wrong.keys())} did not fit; placed ${[...mended.placed.values()].join(', ') || 'none'}; without a place ${list(left)}`);
  const whole = { ...solved, cameras: [...cameras.values()].sort((a, b) => a.picture - b.picture) };
  // Of a glass jar, half the cameras seemed wrong, and none got better.
  const agreeing = (scan: SolvedScan) => {
    const seen = scan === solved || scan === whole ? rays : features.map((f) => (f ? straightRays(f.room, scan.focal, width, height, scan.lens) : []));
    const shares = sharesOf(sure, new Map(scan.cameras.map((camera) => [camera.picture, camera])), seen, scan.focal);
    return shares.reduce((sum, { fit }) => sum + fit, 0);
  };
  const candidates = [solved, whole, ...(again < LED_ASTRAY && !areFew ? [] : [adjustTogether(whole, sure, features, rays)])];
  const counts = candidates.map(agreeing);
  log(`matches that agree: ${counts.join(', ')}`);
  // What is taken out always costs a few that agreed by chance.
  const best = 1 + counts.slice(1).indexOf(Math.max(...counts.slice(1)));
  return candidates[counts[0] > counts[best] * BY_CHANCE ? 0 : best];
}

/** With so many wrong cameras in it, the solver's own adjustment bent the right ones and the lens as well. */
function adjustTogether(solved: SolvedScan, sure: Pair[], features: (PictureFeatures | null)[], rays: Vec3[][]): SolvedScan {
  const { focal, width, height } = solved;
  const at = new Map(solved.cameras.map((camera, number) => [camera.picture, { camera, number }]));
  const points: Vec3[] = [];
  const obs: Problem['obs'] = [];
  for (const track of tracksOf(sure.filter(({ a, b }) => at.has(a) && at.has(b)))) {
    const seen = track.map(([picture, feature]) => ({ ...at.get(picture)!, feature, ray: rays[picture][feature] }));
    const point = nearestTo(seen.map(({ camera }) => positionOf(camera)), seen.map(({ camera, ray }) => normalize(turn(transpose(camera.R), ray))));
    if (!point.every(Number.isFinite)) continue;
    const fitting = seen.filter(({ camera, ray }) => {
      const [x, y, z] = move(camera, point);
      return z > 0 && Math.hypot(x / z - ray[0], y / z - ray[1]) * focal < STILL_FITS;
    });
    if (fitting.length < 2) continue;
    for (const { camera, number, feature } of fitting) {
      const { x, y } = features[camera.picture]!.room;
      obs.push({ ci: number, pi: points.length, u: x[feature], v: y[feature] });
    }
    points.push(point);
  }
  const cams = solved.cameras.map(({ R, t }) => ({ R: [...R], t: [...t] as Vec3 }));
  // Without the bend of the lens: with it, a scan of a glass jar came out far too bent.
  const { f } = bundleAdjust({ cams, points, obs, f: focal, cx: width / 2, cy: height / 2 }, { maxIters: 25, huberPx: 2, refineDistortion: false });
  return { ...solved, focal: f, lens: { k1: 0, k2: 0 }, cameras: solved.cameras.map(({ picture }, i) => ({ picture, ...cams[i] })) };
}

/** Which features of all pictures are the same spot: picture and number of each. Left out where two are in one picture. */
export function tracksOf(sure: Pair[]): [number, number][][] {
  const MOST = 1e6;
  const next = new Map<number, number>();
  const last = (key: number): number => {
    let end = key;
    while (next.get(end) !== undefined) end = next.get(end)!;
    for (let k = key; k !== end;) {
      const after = next.get(k)!;
      next.set(k, end);
      k = after;
    }
    return end;
  };
  const all = new Set<number>();
  for (const { a, b, agreeing } of sure) {
    for (let k = 0; k < agreeing.length; k += 2) {
      const [p, q] = [a * MOST + agreeing[k], b * MOST + agreeing[k + 1]];
      all.add(p).add(q);
      const [from, to] = [last(p), last(q)];
      if (from !== to) next.set(from, to);
    }
  }
  const tracks = new Map<number, [number, number][]>();
  for (const key of all) {
    const end = last(key);
    if (!tracks.has(end)) tracks.set(end, []);
    tracks.get(end)!.push([Math.floor(key / MOST), key % MOST]);
  }
  return [...tracks.values()].filter((track) => new Set(track.map(([picture]) => picture)).size === track.length);
}

/** Gives pictures a camera, always the one next that most known points agree on, because each brings new points. With `areFew` all at once that clearly have one: trying each again after every other took 8 s for 32 pictures. */
function placeLeft(left: Set<number>, cameras: Map<number, SolvedPicture>, sure: Pair[], rays: Vec3[][], focal: number, matchesWith: (picture: number, known: Map<number, Point>[]) => Match[], placed: Map<number, string>, areFew: boolean): void {
  const known: Map<number, Point>[] = rays.map(() => new Map());
  for (const pair of sure) learnPoints(pair, cameras, rays, focal, known);
  const tried = new Map<number, { count: number; found: ReturnType<typeof placeBy> }>();
  for (;;) {
    for (const picture of left) {
      const matches = matchesWith(picture, known);
      if (tried.get(picture)?.count !== matches.length) tried.set(picture, { count: matches.length, found: placeBy(matches, focal, picture) });
    }
    const agreeing = (picture: number) => tried.get(picture)?.found?.agreeing ?? 0;
    const best = [...left].reduce((most, picture) => (agreeing(picture) > agreeing(most) ? picture : most), -1);
    if (best < 0) return;
    const isClear = (picture: number) => areFew && agreeing(picture) >= Math.max(PLENTY_OF_POINTS, (tried.get(picture)?.found?.of ?? Infinity) * CLEAR_SHARE);
    const now = new Set([...left].filter((picture) => picture === best || isClear(picture)));
    for (const picture of now) {
      const { motion, agreeing, of } = tried.get(picture)!.found!;
      cameras.set(picture, { picture, ...motion });
      left.delete(picture);
      placed.set(picture, `${picture} (${agreeing} of ${of})`);
    }
    for (const pair of sure) if (now.has(pair.a) || now.has(pair.b)) learnPoints(pair, cameras, rays, focal, known);
  }
}

const everyTwo = (pictures: number[]) => pictures.flatMap((a, i) => pictures.slice(i + 1).map((b): [number, number] => [a, b]));

/** What these pictures surely have in common, of the room. */
export async function surelyShared(pictures: number[], features: (PictureFeatures | null)[], pairs: RoomPairs): Promise<Pair[]> {
  const every = everyTwo(pictures);
  return surePairs(every, await pairs.match(every), features, pairs);
}

async function surePairs(every: [number, number][], matches: number[][], features: (PictureFeatures | null)[], pairs: RoomPairs): Promise<Pair[]> {
  const enough = every.flatMap(([a, b], k) => (matches[k].length / 2 < FEWEST_LIKELY ? [] : [{ a, b, matches: matches[k] }]));
  const checked = await believable(enough.map(({ a, b, matches }) => pairToCheck(features[a]!, features[b]!, a, b, matches, PHONE_LENS)), pairs.check, FEWEST);
  return enough.flatMap(({ a, b, matches }, k) => {
    const found = checked[k];
    if (!found) return [];
    return [{ a, b, agreeing: Array.from(found).flatMap((m) => [matches[m * 2], matches[m * 2 + 1]]), of: matches.length / 2 }];
  });
}

/** Per pair which share of its matches agrees with the cameras. */
function sharesOf(sure: Pair[], cameras: Map<number, SolvedPicture>, rays: Vec3[][], focal: number): { a: number; b: number; fit: number; share: number }[] {
  return sure.flatMap(({ a, b, agreeing }) => {
    if (!cameras.has(a) || !cameras.has(b)) return [];
    const E = lineBetween(cameras.get(a)!, cameras.get(b)!);
    let fit = 0;
    for (let k = 0; k < agreeing.length; k += 2) if (Math.abs(offLine(E, rays[a][agreeing[k]], rays[b][agreeing[k + 1]])) * focal < OFF) fit++;
    return [{ a, b, fit, share: fit / (agreeing.length / 2) }];
  });
}

/** Takes the camera that agrees least with its pairs away, until all agree. Gives those. */
function takeOutWrong(cameras: Map<number, SolvedPicture>, sure: Pair[], rays: Vec3[][], focal: number): SolvedPicture[] {
  const shares = sharesOf(sure, cameras, rays, focal);
  const wrong: SolvedPicture[] = [];
  for (;;) {
    const own = new Map<number, number[]>();
    for (const { a, b, share } of shares) {
      if (!cameras.has(a) || !cameras.has(b)) continue;
      for (const i of [a, b]) own.set(i, [...(own.get(i) ?? []), share]);
    }
    const worst = [...own].map(([i, list]) => ({ i, share: percentile(list, 0.5) })).reduce((least, one) => (one.share < least.share ? one : least), { i: -1, share: RIGHT });
    if (worst.i < 0) return wrong;
    wrong.push(cameras.get(worst.i)!);
    cameras.delete(worst.i);
  }
}

/** Finds where in the room the matches of a pair are. A point that is known from views further apart stays. */
export function learnPoints({ a, b, agreeing }: Pair, cameras: Map<number, SolvedPicture>, rays: Vec3[][], focal: number, known: Map<number, Point>[]): void {
  const [first, second] = [cameras.get(a), cameras.get(b)];
  if (!first || !second) return;
  const [from, to] = [positionOf(first), positionOf(second)];
  const [out, back] = [transpose(first.R), transpose(second.R)];
  for (let k = 0; k < agreeing.length; k += 2) {
    const [f, g] = [agreeing[k], agreeing[k + 1]];
    const [u, v] = [normalize(turn(out, rays[a][f])), normalize(turn(back, rays[b][g]))];
    const apart = dot(u, v);
    if (apart > Math.cos((WIDE_ENOUGH * Math.PI) / 180)) continue;
    const between = subtract(from, to);
    const [p, q, rest] = [dot(u, between), dot(v, between), 1 - apart * apart];
    const [far, distant] = [(apart * q - p) / rest, (q - apart * p) / rest];
    const [near, other] = [add(from, scale(u, far)), add(to, scale(v, distant))];
    if (far <= 0 || distant <= 0 || (length(subtract(near, other)) / far) * focal > POINT_OFF) continue;
    const at = scale(add(near, other), 0.5);
    for (const [points, feature] of [[known[a], f], [known[b], g]] as const) if (!(points.get(feature)!?.apart <= apart)) points.set(feature, { at, apart });
  }
}

/** The matches between a picture and the known points of another, which comes first or second (`side`) in `matches`. */
export function toKnown(matches: number[], side: 0 | 1, own: Vec3[], known: Map<number, Point>): Match[] {
  const out: Match[] = [];
  for (let k = 0; k < matches.length; k += 2) {
    const point = known.get(matches[k + side]);
    const feature = matches[k + 1 - side];
    if (point) out.push({ feature, at: point.at, ray: own[feature] });
  }
  return out;
}

/** Undefined when too few of the matches agree on a place. */
export function placeBy(matches: Match[], focal: number, seed: number): { motion: Motion; agreeing: number; of: number } | undefined {
  const count = (list: Match[]) => new Set(list.map(({ feature }) => feature)).size;
  const of = count(matches);
  const needed = Math.max(FEWEST_POINTS, of * SHARE);
  if (of < needed) return undefined;
  const agreeWith = (motion: Motion, off = POINT_OFF) => matches.filter(({ at, ray }) => {
    const [x, y, z] = move(motion, at);
    return z > 0 && Math.hypot(x / z - ray[0], y / z - ray[1]) * focal < off;
  });
  const random = dice(seed + 1);
  let best: { motion?: Motion; agreeing: number } = { agreeing: 0 };
  // Enough to draw three right ones with near certainty, given the share that agrees.
  for (let k = 0, tries = TRIES; k < tries; k++) {
    const three = [0, 1, 2].map(() => matches[Math.floor(random() * matches.length)]);
    if (count(three) < 3) continue;
    for (const { R, C } of standsFor(three.map(({ at }) => at), three.map(({ ray }) => normalize(ray)))) {
      const motion = { R, t: scale(turn(R, C), -1) };
      const agreeing = count(agreeWith(motion));
      if (agreeing <= best.agreeing) continue;
      best = { motion, agreeing };
      tries = Math.min(TRIES, Math.log(0.001) / Math.log(1 - Math.min(0.99, agreeing / of) ** 3));
    }
  }
  if (!best.motion) return undefined;
  let { motion } = best;
  for (const off of [2, 1.5, 1, 1, 1, 1]) motion = nudge(motion, agreeWith(motion, POINT_OFF * off));
  const agreeing = count(agreeWith(motion));
  return agreeing < needed ? undefined : { motion, agreeing, of };
}

/** One step towards where the points appear where they were seen. */
function nudge(motion: Motion, matches: Match[]): Motion {
  const H = new Float64Array(36);
  const g = new Float64Array(6);
  for (const { at, ray } of matches) {
    const [x, y, z] = move(motion, at);
    const slopes: [Vec3, number][] = [[[1 / z, 0, -x / z / z], x / z - ray[0]], [[0, 1 / z, -y / z / z], y / z - ray[1]]];
    for (const [slope, off] of slopes) {
      const row = [...cross([x, y, z], slope), ...slope];
      for (let i = 0; i < 6; i++) {
        g[i] -= row[i] * off;
        for (let j = 0; j < 6; j++) H[i * 6 + j] += row[i] * row[j];
      }
    }
  }
  for (let i = 0; i < 6; i++) H[i * 7] = H[i * 7] * (1 + 1e-6) + 1e-12;
  const step = solveSystem(H, g);
  if (!step.every(Number.isFinite)) return motion;
  const about: Vec3 = [step[0], step[1], step[2]];
  const R = turnAround(normalize(about), length(about));
  return { R: multiply(R, motion.R), t: add(turn(R, motion.t), [step[3], step[4], step[5]]) };
}
