// From a tap to the whole object. Asked about one point, the model likes to
// answer with a part: one sticker of a cube, the rim of a mug. Asked with a box
// of about the right size it gives the whole thing. So this asks with many
// boxes, and takes the answer that is both sure and large.

import { A_PART, withoutThin } from '../shape/body';
import { areaOf, boxAround, contains, deepestPoint, edgeShare, partArea, sharedArea, spreadPoints, tidy, GRID, INSIDE, WHOLE as EVERYWHERE, type Box, type Point } from './masks';

export interface Prompt {
  /** On the object. */
  points: Point[];
  /** Around the object. */
  box: Box;
  /** On things next to it. */
  not?: Point[];
}
export interface Answer {
  mask: Uint8Array;
  /** The model's own guess at how right the outline is, 0 to 1. */
  confidence: number;
}
export interface Found extends Answer {
  prompt: Prompt;
  area: number;
}

/** Sides of the boxes around the tap, as shares of the view. */
const CENTRED = [0.25, 0.4, 0.55, 0.75, 1, 1.4];
/** Tried when those found nothing convincing, with the tap off-centre: people also tap an edge or a corner. */
const OFF_CENTRE = [0.45, 0.7];
const SHIFTS = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, y]) => [x * 0.3, y * 0.3]);
/** Whole objects score this or higher, parts and mixtures mostly lower. */
const SURE = 0.95;
/** What doubling the size is worth in confidence. More picks up shadows, less picks parts. Anything from 0.02 to 0.05 works. */
const SIZE_BONUS = 0.03;
/**
 * An outline that holds the best one and more, by this factor, is the whole of
 * which that was a part, such as a mug with its handle, if the model is nearly
 * as sure of it. Of 72 test taps this changed two, both for the better.
 */
const WHOLE = [1.08, 3];
const NEARLY = 0.02;
/** Larger than this, or reaching further around the view than this, is the table. */
const MAX_AREA = 0.55;
const MAX_EDGE = 0.2;
/** More than this apart from the tapped part, and the model has taken something else along. */
const MAX_APART = 0.1;
/** How far, in sizes of a part, the box is grown to look for the rest of it. */
const STICKS_OUT = 0.35;
/** Smaller than this may well be a part, so it is worth more questions. */
const SMALL = 0.03;

/**
 * The object at the tap, or null when the model finds none. All places are in the
 * same view, of which the picture fills `frame`. With `part`, the box around what
 * was found so far, it only looks for something larger.
 */
export async function findObject(ask: (prompt: Prompt) => Promise<Answer>, tap: Point, frame = EVERYWHERE, part?: Box): Promise<Found | null> {
  const found: Found[] = [];
  const value = ({ confidence, area }: Found) => confidence + SIZE_BONUS * Math.log2(area);
  const best = () => found.reduce<Found | null>((a, b) => (a && value(a) >= value(b) ? a : b), null);

  async function check(prompt: Prompt): Promise<Found | null> {
    const answer = await ask(prompt);
    const area = areaOf(answer.mask);
    if (partArea(answer.mask, tap) < Math.max(1e-6, area * (1 - MAX_APART)) || area > MAX_AREA || edgeShare(answer.mask, frame) > MAX_EDGE) return null;
    const result = { ...answer, prompt, area };
    found.push(result);
    return result;
  }
  async function probe(box: Box) {
    const first = await check({ points: [tap], box });
    if (!first) return;
    // Its own box is a better question than the guess that led to it.
    const own = boxAround(first.mask)!;
    await check({ points: [tap], box: own });
    if (first.confidence < SURE) await check({ points: [tap], box: grown(own, 0.25) });
  }
  /** Sees whether what was found is part of something larger. */
  async function climb() {
    for (let step = 0; step < 6; step++) {
      const from = best();
      if (!from) return;
      for (const by of [0.15, 0.35, 0.7]) {
        const next = await check({ points: spreadPoints(from.mask, tap, 4), box: grown(boxAround(from.mask)!, by) });
        if (next && value(next) > value(from) && sharedArea(next.mask, from.mask) > 0.9 * from.area) break;
      }
      if (best() === from) return;
    }
  }

  for (const size of CENTRED) if (!part || size > longest(part)) await probe(square(tap.x, tap.y, size));
  if (part) for (const box of stretched(part)) await probe(box);
  await climb();
  const sofar = best();
  if (part) return sofar;
  if (!sofar || sofar.confidence < SURE || sofar.area < SMALL) {
    for (const size of OFF_CENTRE) for (const [dx, dy] of SHIFTS) await probe(square(tap.x + dx * size, tap.y + dy * size, size));
    await climb();
  }
  const one = best();
  if (!one) return null;
  return found
    .filter((all) => all.confidence >= Math.max(SURE, one.confidence - NEARLY) && all.area > one.area * WHOLE[0] && all.area < one.area * WHOLE[1])
    .filter((all) => sharedArea(all.mask, one.mask) > 0.95 * one.area)
    .reduce((a, b) => (b.area > a.area ? b : a), one);
}

/** How much further than both outlines the box may reach. */
const LOOSER = [0, 0.1, 0.25];
/** An answer that lost more than this of what was there before is about something else. */
const KEEPS = 0.9;

/** On about 20 taps in real and computer-made pictures, right corrections scored 0.92 or higher, and those that took the table or the wall along 0.89 at most. */
const SENSIBLE = 0.9;
/** The frame of glasses never scores that high, and when all of the answer is thin there is no table in it. */
const SENSIBLE_THIN = 0.8;

/** Whether it has parts as thin as a straw, or nothing else. */
export function thinIn(mask: Uint8Array): 'parts' | 'all' | undefined {
  const { share } = withoutThin({ mask: tidy(mask, GRID), width: GRID, height: GRID });
  return share === 1 ? 'all' : share > A_PART ? 'parts' : undefined;
}

/** In an outline of thin parts only, a smaller piece may be the end of one. The tip of an arm of glasses was 3.3 percent of the rest, the end of a chain 3.8. */
const THIN_SPECK = 0.02;
/** The outline as the person gets to see it. A tap on what was left out as a speck is a tap beside the object. */
export const shown = (mask: Uint8Array, thin?: 'parts' | 'all') => tidy(mask, GRID, thin === 'all' ? THIN_SPECK : undefined);

/** Earlier taps on this outline, which later ones may not undo. */
export interface Corrections {
  added: Point[];
  removed: Point[];
}

/**
 * Corrects an outline by a tap: outside it, on a part that is missing, or
 * inside it, on something that does not belong. Null when the model cannot see
 * it that way.
 */
export async function correct(ask: (prompt: Prompt) => Promise<Answer>, object: Answer, tap: Point, earlier: Corrections = { added: [], removed: [] }, frame = EVERYWHERE): Promise<Found | null> {
  // A tap on the same spot means the person changed their mind.
  const elsewhere = ({ x, y }: Point) => Math.hypot(x - tap.x, y - tap.y) > 2 * FINGER;
  const [added, removed] = [earlier.added.filter(elsewhere), earlier.removed.filter(elsewhere)];
  const answers = await (contains(object.mask, tap) ? removePart : addPart)(ask, object, tap, removed, frame);
  const thin = thinIn(object.mask) === 'all';
  const has = (mask: Uint8Array, place: Point) => sharedArea(mask, around(place)) > 0;
  return answers
    .filter(({ mask, confidence }) => confidence >= Math.min(SENSIBLE, object.confidence) || (thin && confidence >= SENSIBLE_THIN && thinIn(mask) === 'all'))
    .filter(({ mask }) => added.every((place) => has(mask, place)) && !removed.some((place) => contains(mask, place)))
    .reduce<Found | null>((a, b) => (a && a.confidence >= b.confidence ? a : b), null);
}

/** Asks for the same object in another view. Null when the model sees something else there. `place` takes a place in the old view to the new one, and `moved` is the box there. */
export async function findAgain(ask: (prompt: Prompt) => Promise<Answer>, { prompt: { points, box, not }, area }: Found, place: (at: Point) => Point | null, moved: Box): Promise<Found | null> {
  const inside = points.map(place);
  if (inside.includes(null)) return null;
  const prompt: Prompt = { points: inside as Point[], box: moved, ...(not && { not: not.map(place).filter((p) => p !== null) }) };
  const answer = await ask(prompt);
  const shrunk = ((moved.right - moved.left) * (moved.bottom - moved.top)) / ((box.right - box.left) * (box.bottom - box.top));
  const now = areaOf(answer.mask);
  return Math.abs(now / (area * shrunk) - 1) < 1 - KEEPS_AGAIN ? { ...answer, prompt, area: now } : null;
}
/** Smaller in the view, so outlined less exactly. */
const KEEPS_AGAIN = 0.75;

/** For an object that the old view cut off. The box ends there too, so the model is asked again with boxes that go on. */
export async function findRest(ask: (prompt: Prompt) => Promise<Answer>, object: Found, place: (at: Point) => Point | null, moved: Box): Promise<Found | null> {
  let found = await findAgain(ask, object, place, moved);
  for (const by of LOOSER.slice(0, 2)) {
    if (!found) break;
    const prompt: Prompt = { ...found.prompt, box: grown(boxAround(found.mask)!, by) };
    const answer = await ask(prompt);
    const area = areaOf(answer.mask);
    if (area > found.area && area < found.area / KEEPS_AGAIN && answer.confidence >= Math.max(SENSIBLE, found.confidence - NEARLY)) found = { ...answer, prompt, area };
  }
  return found;
}

/** The model takes this many points, and counts a box as two. */
const MOST_POINTS = 6;
/** Of what was taken off, the last few matter most. */
const reminders = (removed: Point[]) => removed.slice(-3);

async function removePart(ask: (prompt: Prompt) => Promise<Answer>, object: Answer, tap: Point, removed: Point[], frame: Box): Promise<Found[]> {
  const part = await findObject(ask, tap, frame);
  // When the model sees the two as one, at least the spot itself has to go.
  const apart = part && sharedArea(part.mask, object.mask) < KEEPS * areaOf(object.mask) ? part.mask : around(tap);
  const rest = tidy(object.mask.map((value, i) => (apart[i] >= INSIDE ? 0 : value)), GRID);
  const box = boxAround(rest);
  if (!box) return [];
  const not = reminders([...removed, tap]);
  const points = spreadPoints(rest, deepestPoint(rest), 3);
  const answers: Found[] = [];
  for (const by of LOOSER) {
    const prompt = { points, box: grown(box, by), not };
    const answer = await ask(prompt);
    answers.push({ ...answer, prompt, area: areaOf(answer.mask) });
  }
  return answers.filter(({ mask, area }) => !contains(mask, tap) && area < areaOf(object.mask) && sharedArea(mask, rest) > KEEPS * areaOf(rest));
}

/** As far from the tap as a finger may be off, in shares of the view. */
const FINGER = 0.04;
function around({ x, y }: Point): Uint8Array {
  const near = (i: number) => Math.hypot(((i % GRID) + 0.5) / GRID - x, (Math.floor(i / GRID) + 0.5) / GRID - y) < FINGER;
  return Uint8Array.from({ length: GRID * GRID }, (_, i) => (near(i) ? 255 : 0));
}

async function addPart(ask: (prompt: Prompt) => Promise<Answer>, object: Answer, tap: Point, removed: Point[], frame: Box): Promise<Found[]> {
  const before = areaOf(object.mask);
  const part = await findObject(ask, tap, frame);
  const upToTap = holding(boxAround(object.mask), { left: tap.x, top: tap.y, right: tap.x, bottom: tap.y });
  const inside = spreadPoints(object.mask, deepestPoint(object.mask), 3);
  const not = reminders(removed);
  const answers: Found[] = part ? [part] : [];
  // A finger beside a thin handle does not point at it, but its box still reaches there.
  const onPart = part ? spreadPoints(part.mask, tap, 3) : [tap];
  const room = MOST_POINTS - not.length;
  const kept = inside.slice(0, Math.max(1, Math.min(3, room - 1)));
  const questions: [Point[], Box][] = [[[...kept, ...onPart.slice(0, room - kept.length)], holding(part && boxAround(part.mask), upToTap)]];
  questions.push([inside, questions[0][1]]);
  // Close to something as thin as a straw, the part found may be what is behind it.
  if (part) questions.push([inside, upToTap]);
  for (const [points, box] of questions) {
    for (const by of LOOSER) {
      const prompt: Prompt = { points, box: grown(box, by), ...(not.length && { not }) };
      const answer = await ask(prompt);
      answers.push({ ...answer, prompt, area: areaOf(answer.mask) });
    }
  }
  const finger = around(tap);
  const gained = (mask: Uint8Array) => mask.some((value, i) => value >= INSIDE && finger[i] && object.mask[i] < INSIDE);
  const edge = Math.max(MAX_EDGE, edgeShare(object.mask, frame));
  return answers.filter(({ mask, area }) => gained(mask) && area < MAX_AREA && edgeShare(mask, frame) <= edge && sharedArea(mask, object.mask) > KEEPS * before);
}

const holding = (one: Box | null, { left, top, right, bottom }: Box): Box =>
  one ? { left: Math.min(left, one.left), top: Math.min(top, one.top), right: Math.max(right, one.right), bottom: Math.max(bottom, one.bottom) } : { left, top, right, bottom };

const square = (x: number, y: number, size: number) => clip({ left: x - size / 2, top: y - size / 2, right: x + size / 2, bottom: y + size / 2 });

export function grown({ left, top, right, bottom }: Box, by: number): Box {
  const [dx, dy] = [(right - left) * by, (bottom - top) * by];
  return clip({ left: left - dx, top: top - dy, right: right + dx, bottom: bottom + dy });
}

const longest = ({ left, top, right, bottom }: Box) => Math.max(right - left, bottom - top);

/** The box grown to all sides, and to one side at a time, because what is missing mostly sticks out on one side. */
function stretched({ left, top, right, bottom }: Box): Box[] {
  const [dx, dy] = [(right - left) * STICKS_OUT, (bottom - top) * STICKS_OUT];
  return [[dx, dy, dx, dy], [0, dy, 0, 0], [0, 0, 0, dy], [dx, 0, 0, 0], [0, 0, dx, 0]].map(([l, t, r, b]) => clip({ left: left - l, top: top - t, right: right + r, bottom: bottom + b }));
}

const clip = (box: Box): Box => ({ left: Math.max(0, box.left), top: Math.max(0, box.top), right: Math.min(1, box.right), bottom: Math.min(1, box.bottom) });
