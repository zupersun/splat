// The person turns the object to show its other sides. Each resting position
// gives a partial shape; this finds how they fit together.

import { alone, type Crew } from '../work/crew';
import type { DepthMap } from '../surface/depth';
import { judge, settling, sideOf, spread, type Side, type Verdict, type Worth } from './fit';
import { agreements, matchLandmarks, placeLandmarks, type Agreement, type Landmarks } from './landmarks';
import type { Paint } from '../paint/paint';
import type { Place } from '../place';
import type { Shot } from '../shot';
import type { Points } from '../surface/surface';
import type { Turned } from '../positions/turned';
import { add, chain, degreesApart, dot, length, levelAxes, move, multiply, scale, STILL, subtract, turn, turnAround, undo, type Mat3, type Motion, type Vec3 } from '../vec';

/** One resting position and what is known of the object from it. */
export interface Part {
  shots: Shot[];
  place: Place;
  points: Points;
  paint: Paint;
  maps: DepthMap[];
  /** What the print on the object told, if anything. */
  turned?: Turned;
  /** It was filmed from about one spot, so its shape was made with pictures of others too, laid as the print told. */
  borrowed?: boolean;
}

/** How the object was turned between two positions, taking the second to the first, when its print told. */
export function toldByPrint({ turned: a }: Pick<Part, 'turned'>, { turned: b }: Pick<Part, 'turned'>): Motion | null {
  return a && b && a.bunch === b.bunch ? chain(undo(a.toFirst), b.toFirst) : null;
}

/** Ways to take the second position to the first that the print makes likely, though it could not be sure. */
export function hintedByPrint({ turned: a }: Pick<Part, 'turned'>, { turned: b }: Pick<Part, 'turned'>): Agreement[] {
  if (!a || !b) return [];
  const ways = [
    ...(b.likely ?? []).filter(({ bunch }) => bunch === a.bunch),
    ...(a.likely ?? []).filter(({ bunch }) => bunch === b.bunch).map((way) => ({ ...way, motion: undo(way.motion) })),
  ];
  const hints = ways.map(({ motion, matching }) => ({ ...chain(undo(a.toFirst), chain(motion, b.toFirst)), matches: matching, printed: true })).sort((p, q) => q.matches - p.matches);
  // Both bunches know it, and they may have been compared more than once on the way.
  return hints.filter((hint, n) => !hints.slice(0, n).some((other) => degreesApart(other.R, hint.R) < SAME_TURN)).slice(0, FITS);
}

export interface Joined {
  /** Takes places as they were in each position to where they are in the first. */
  motions: Motion[];
  /** How badly the positions fit. Good joins stay under about 8, and go far below 0 when patterns match as well. */
  misfit: number;
  /** Another, clearly different way that fits nearly as well. Which is right shows better once both are lined up exactly. */
  rival?: Motion[];
  /** More ways, best first, each clearly different from the one before. They are only of use when that one turns out to be impossible. */
  others: Motion[][];
  /** Of two positions, every way that was found, also those that show so little in both that they could not compete. */
  spare?: Motion[][];
  /** Number of the position to leave out if they do not fit. See leastFitting. */
  worst: number;
}

/** Pictures per position that landmarks are looked for in. */
const LANDMARK_PICTURES = 9;
/** A spot that stayed put while the object turned, within this many reaches, is a highlight or a shadow. */
const STAYED = 0.2;
/** Degrees between the turns that are tried. */
const TRY_EVERY = 15;
/** When the best fit is worse than this, other slides are tried too. */
const POOR_FIT = 0.016;
/** Likewise for the whole score, with colours and patterns. Below it, something besides the shape matches. */
const DOUBTFUL = 0;
const TURNS_APART = 20;
const SLIDE_TRIES = 6;
const SLIDE_BY = 0.35;
/** Of many tries, each gets this many rounds first, and this share of them the rest. */
const FIRST_ROUNDS = 2;
const PROMISING = 0.25;
/** Ways to lay it on its side, evenly around, each then turned like the upright one. */
const TIPS = 8;
/** Fits kept for each pair of positions, arrangements kept while growing, and arrangements compared in full. */
const FITS = 6;
const ARRANGEMENTS = 50;
const FINALISTS = 6;
/** With no more arrangements left than this, some helpers would have nothing to do if each took one. */
const FEW = 2;
/** What surely matching patterns are worth, against misfits in thousandths of a reach. */
const ALIKE = 60;
/** Likewise what it costs when all colours clash. Right joins of 19 test scans had 0 to 17% of them, wrong ones of anything colourful 18% or more. */
const CLASHING = 100;
/** Likewise what a way gains that the print makes likely, in its price. */
const PRINTED = 12;
/**
 * The least price of two positions of which nothing shows in both, and the share
 * that must show in both for this to end. Thin shells fit perfectly when they
 * hide from each other, because then nothing can contradict them. A mug turned
 * in six steps was folded onto itself that way. Right ones that share little
 * often had 10 to 20, and right neighbours always shared more than this.
 */
const UNSEEN = 20;
export const SHARED = 0.06;
/** Below the first number of degrees, matching patterns count for nothing; above the second, in full. */
const MOVED = [10, 30];
/** Motions within this many degrees are the same one. */
const SAME_TURN = 9;
/** Lead over the second best that may be luck. A can with one position turned over came within 0.5. */
const CLOSE_CALL = 5;
/** Two ways closer together than this many degrees end up the same once lined up. */
const RIVAL_TURN = 20;
/** The surface's pattern pins what shape cannot, such as how far a mug is turned. It only helps close to the answer. */
const BY_PATTERN: Worth = { tint: 0.25, pattern: 0.02 };

/**
 * How unlike the patterns of two parts are when neither is moved. Of 105 test
 * parts that lay the same way, all but one were below 0.52 and none above 0.61.
 * Of 85 that were turned, none was below 0.68.
 */
const SURELY_SAME = 0.55;
const SAME_PATTERN = 0.63;
/** On a plain object a few spots may match by luck. In the same parts at least 0.82 of the surface could be compared. */
const MOSTLY = 0.7;
/** Likewise their misfit in shape, for when the pattern is not sure: at most 0.014 and at least 0.02. It says less, because a few pictures from one side leave the shape too thick. */
const SAME_SHAPE = 0.02;

/** Whether the object lay the same way in both, so that they are really one part. */
export function layTheSame(a: Part, b: Part): boolean {
  const [sideA, sideB] = [a, b].map((p) => sideOf(p.points, p.paint, p.maps, p.place, 900, 15));
  return looksTheSame(judge(sideA, sideB, STILL));
}

export function looksTheSame({ pattern, shape, alike }: Pick<Verdict, 'pattern' | 'shape' | 'alike'>): boolean {
  // `alike` also counts how much of the surface had a pattern to compare.
  const compared = alike / (1 - pattern);
  return (pattern < SURELY_SAME && compared > MOSTLY) || (pattern < SAME_PATTERN && shape < SAME_SHAPE);
}

/** A way in which one position may fit onto another. */
interface Fit {
  motion: Motion;
  /** How sure the surface's patterns are to belong together, from 0 to 1. */
  alike: number;
}

/** Lower is better for both. */
interface Weight {
  /** What the pictures surely say against it, less what surely matches. Tells whether it is any good. */
  misfit: number;
  /** Likewise, but having nothing to compare counts against it, and a hint from the print for it. That is no proof, and only tells which of several ways to believe. */
  price: number;
}

interface Finalist extends Weight {
  motions: Motion[];
}

interface Pair {
  i: number;
  k: number;
  agreements: Agreement[];
  /** These take position k to position i. */
  fits: Fit[];
  /** More of them, of which nothing shows in both. */
  hidden?: Motion[];
  /** The one fit there is comes from the print, so nothing may contradict it. */
  told?: boolean;
}

export async function joinParts(parts: Part[], beat: (share: number) => void | Promise<void>, crew: Crew = alone()): Promise<Joined> {
  if (parts.length < 2) return { motions: parts.map(() => STILL), misfit: 0, worst: 0, others: [] };
  const told = parts.every((part) => toldByPrint(parts[0], part));
  const landmarks: Landmarks[][] = [];
  for (const part of told ? [] : parts) {
    landmarks.push(spread(part.shots.length, LANDMARK_PICTURES).map((i) => placeLandmarks(part.shots[i].features, part.shots[i].rays, part.maps[i])));
    await beat((0.3 * landmarks.length) / parts.length);
  }
  const side = (points: number, looks: number) => parts.map((p) => sideOf(p.points, p.paint, p.maps, p.place, points, looks));
  const sizes = [side(220, 8), side(350, 10), side(900, 15)];
  const [coarse, , fine] = sizes;
  const briefed = sizes.flat();
  crew.brief(briefed);
  /** The numbers the crew knows them by. */
  const [ofCoarse, ofMiddling, ofFine] = sizes.map((_, size) => parts.map((_, i) => size * parts.length + i));

  const pairs: Pair[] = [];
  const many = (parts.length * (parts.length - 1)) / 2;
  for (let i = 0; i < parts.length; i++) {
    for (let k = i + 1; k < parts.length; k++) {
      const motion = toldByPrint(parts[i], parts[k]);
      if (motion) {
        pairs.push({ i, k, agreements: [], told: true, fits: [{ motion, alike: judge(fine[i], fine[k], motion).alike }] });
        continue;
      }
      const [a, b] = [parts[i].place, parts[k].place];
      const matches = matchLandmarks(landmarks[i], landmarks[k]).filter(
        (m) => length(subtract(subtract(m.a, a.centre), subtract(m.b, b.centre))) > a.reach * STAYED,
      );
      const found = [...hintedByPrint(parts[i], parts[k]), ...agreements(matches, a.reach, FITS)];
      pairs.push({ i, k, agreements: found, ...await findFits(crew, coarse[i], coarse[k], [ofCoarse, ofMiddling, ofFine].map((of) => [of[i], of[k]]), found) });
      await beat(0.3 + (0.4 * pairs.length) / many);
    }
  }

  const score = (sides: Side[], motions: (Motion | null)[], { rough = false, of = pairs } = {}) => {
    const weights: Weight[] = [];
    for (const { i, k, agreements: found, fits } of of) {
      const [a, b] = [motions[i], motions[k]];
      if (!a || !b) continue;
      const r = chain(undo(a), b);
      // Patterns only match when very close, so while the motions are still rough the nearest fit speaks for them.
      const alike = rough ? Math.max(0, ...fits.filter((fit) => same(fit.motion, r, sides[k])).map((fit) => fit.alike)) : undefined;
      weights.push(weighPair(sides[i], sides[k], r, found, alike));
    }
    return meanOf(weights);
  };
  let finalists: Finalist[] = (await arrange(parts.length, pairs, coarse, (motions) => score(coarse, motions, { rough: true }).price, () => beat(0.7))).map((motions) => ({ motions, misfit: Infinity, price: Infinity }));
  // Rounds of fewer finalists, each compared more closely.
  let second: Finalist | undefined;
  let all: Finalist[] | undefined;
  for (const { keep, sides, tries, spread, progress } of [
    { keep: FINALISTS, sides: ofCoarse, tries: 200, spread: 0.03, progress: 0.85 },
    { keep: 2, sides: ofMiddling, tries: 200, spread: 0.015, progress: 0.92 },
    { keep: 1, sides: ofFine, tries: 250, spread: 0.006, progress: 1 },
  ]) {
    finalists = finalists.slice(0, keep);
    const how = { sides, tries, spread, worth: BY_PATTERN };
    const settled = finalists.length > FEW
      ? await crew.all(finalists.map(({ motions }) => ({ kind: 'settle', start: motions, ...how }) as const))
      : await settleShared(crew, sides.map((i) => briefed[i]), finalists.map(({ motions }) => motions), how);
    finalists = settled.map((motions) => ({ motions, ...score(fine, motions) }));
    await beat(progress);
    finalists.sort((p, q) => p.price - q.price);
    all ??= finalists;
    if (finalists.length === 2 && finalists[1].price - finalists[0].price < CLOSE_CALL) second = finalists[1];
  }
  const [{ motions, misfit }] = finalists;
  const unlike = (a: Motion[], b: Motion[]) => a.some((m, k) => degreesApart(m.R, b[k].R) > RIVAL_TURN);
  const rival = second && unlike(second.motions, motions) ? second.motions : undefined;
  const others: Motion[][] = [];
  for (const { motions: way } of all ?? []) if ([motions, ...others].every((other) => unlike(way, other))) others.push(way);
  const strain = parts.map((_, i) => score(fine, motions, { of: pairs.filter((p) => p.i === i || p.k === i) }).price);
  const [{ fits, hidden = [] }] = pairs;
  const spare = parts.length === 2 && !told ? [...fits.map((fit) => fit.motion), ...hidden].map((motion) => [STILL, motion]) : undefined;
  return { motions, misfit, rival, others, spare, worst: leastFitting(strain, parts.map(({ shots }) => shots.length)) };
}

/**
 * The position that fits the others worst, though never the one with the most
 * pictures. Two short stretches that had lost the hood of a toy agreed better
 * with each other than with the whole round before them, and won.
 */
export function leastFitting(strain: number[], pictures: number[]): number {
  const most = pictures.indexOf(Math.max(...pictures));
  const others = strain.flatMap((value, i) => (i === most ? [] : [{ i, value: Number.isNaN(value) ? Infinity : value }]));
  return others.reduce((worst, one) => (one.value > worst.value ? one : worst)).i;
}

/** The same as a `settle` for each of `starts`, but the crew shares out every single try. `how.sides` are the numbers it knows the sides by. */
export async function settleShared(crew: Crew, sides: Side[], starts: Motion[][], how: { sides: number[]; tries: number; spread: number; worth: Worth }): Promise<Motion[][]> {
  const all = starts.map((start) => settling(sides, start, how.tries, how.spread));
  let steps = all.map((one) => one.next());
  while (steps.some(({ done }) => !done)) {
    const asked = steps.map((step) => (step.done ? [] : step.value));
    const misfits = await crew.all(asked.flat().map((motions) => ({ kind: 'misfit', sides: how.sides, motions, worth: how.worth }) as const));
    steps = steps.map((step, i) => (step.done ? step : all[i].next(misfits.splice(0, asked[i].length))));
  }
  return steps.map(({ value }) => value as Motion[]);
}

/**
 * The best way, or, when it contradicts itself, whichever has the lowest price
 * now. They were ranked before they were lined up. A carton whose back looks
 * like its front had -16 folded and 61 once lined up, and 13 the right way.
 * That another way does not contradict itself is no reason to take it: in the
 * right one of a mug a position stuck out by a hair, in a wrong one none did.
 */
export function fallBack<W>(best: W, others: (() => W)[], isGood: (way: W) => boolean, priceOf: (way: W) => number): W {
  if (isGood(best)) return best;
  const [first, ...rest] = [best, ...others.map((next) => next())].map((way) => ({ way, price: priceOf(way) }));
  return rest.reduce((least, next) => (next.price < least.price ? next : least), first).way;
}

/** How exactly two positions fit by the planes that touch the object, in reaches. */
export interface Outlined {
  motions: Motion[];
  apart: number;
  /** Likewise within one of them. */
  within: number;
  /** Nothing contradicts it. */
  good: boolean;
}

const differs = (a: Outlined, b: Outlined) => a.motions.some((m, k) => degreesApart(m.R, b.motions[k].R) > RIVAL_TURN);

/** As close as this is close, also when it is closer still within one position. Of 27 right joins none had more than 0.011. */
const CLOSE = 0.01;
/** Any other way must be this many times as far apart. */
const CLEARLY = 1.4;
/**
 * Of a mirror nothing but the outlines can tell, so less is enough. In 13 builds from two films of a chrome case the
 * closest way was always the right one, the next at least 1.24 times as far apart, and it could be a hair further apart
 * than one position is by itself. A cube fits its outline on any side: there the closest was wrong, by 1.11 at most.
 */
const OF_A_MIRROR = { clearly: 1.2, roomier: 1.1 };

/**
 * A position that does not fit is left out: a side missing looks better than
 * two sides smeared over each other. See Joined for what is usual.
 */
export const UNFIT = 10;
/** Shape, colour and pattern together. Of 588 right pairs in 34 scans none had more than 22. */
export const AT_ODDS = 30;
/** Surfaces this close, in reaches, are one and the same. A mug had 0.0003 the right way, and wrong ways of anything 0.0078 and more. */
const SAME_SURFACE = 0.004;

/**
 * Whether the colours allow what the outlines say. Under a lamp at its side, whatever is turned over swaps its bright
 * half with its dark one, and then even the right way looks bad: a mug had 16.5. So where the surfaces are one, and it
 * is nothing round that fits its outlines however far it is turned, colours only refuse what no right pair ever had.
 */
export const coloursAllow = ({ misfit, shape, isRound }: { misfit: number; shape: number; isRound: () => boolean }): boolean =>
  misfit <= UNFIT || (misfit <= AT_ODDS && shape <= SAME_SURFACE && !isRound());

/**
 * The way that the outlines prove, if any. An open case for earbuds showed 1 to
 * 2% of its surface in both positions, so nothing on it could tell the ways
 * apart, but only in the right one its outlines fit as in one position. For a
 * cube that says nothing, because it fits its own outline on any side.
 *
 * A mirror may be the same from above and below. Then its shape comes out right
 * either way, and only which reflections go where is open. With `up`, it counts
 * as turned over: that is what people pick a thing up for between two rounds.
 */
export function clearest<W extends Outlined>(ways: W[], isMirror = false, up?: Vec3): W | undefined {
  const { clearly, roomier } = isMirror ? OF_A_MIRROR : { clearly: CLEARLY, roomier: 1 };
  const fits = ({ good, apart, within }: W) => good && apart <= Math.max(CLOSE, within * roomier);
  const [best, ...rest] = [...ways].sort((p, q) => p.apart - q.apart);
  if (!best || !fits(best)) return undefined;
  const rivals = rest.filter((way) => way.apart < best.apart * clearly && differs(way, best));
  if (!rivals.length) return best;
  if (!isMirror || !up || !rivals.every(fits)) return undefined;
  const over = [best, ...rivals].filter(({ motions }) => motions.some(({ R }) => dot(turn(R, up), up) < 0));
  return over.length && over.every((way) => !differs(way, over[0])) ? over[0] : undefined;
}

/** One position may stick out of the outlines and depths of another by this much, in reaches. Two that share little of a mug had up to 0.025 when right, and wrong ones that the outlines allowed 0.029 and more. */
export const STICKS_OUT = 0.027;
/**
 * A bag or a plush toy sinks into another shape once it is turned over. Its outlines then never fit as in one position,
 * and right ways are as far apart as wrong ones of a hard object. On a leather pouch it was 0.026.
 */
const ALMOST = 0.03;
const AHEAD = 1.25;
/** Colours fit worse then too: that pouch had 9.5 to 9.9, and 23.6 with its ends swapped, where its outlines were even closer. */
const REFUSED = 15;
/** Degrees. Something that was tipped by less shows no side that was hidden before. */
const TIPPED = 45;

/**
 * The way that a soft thing most likely lay in the second round, if one is clearly closer than all others that show
 * another side of it. That is no proof, so those pictures may only colour what no other shows. `shape` is how far the
 * surfaces are apart where both have one, and `misfit` as in Weight. When several ways are about as close, it is the
 * one `told` by what shows in both, if that is among them.
 */
export function almostProven<W extends Outlined & { shape: number; misfit: number }>(ways: W[], up: Vec3, told?: W): W | undefined {
  const isTipped = ({ motions }: W) => dot(turn(motions[1].R, up), up) < Math.cos((TIPPED * Math.PI) / 180);
  const [best, ...rest] = ways.filter(({ shape, misfit }) => shape <= STICKS_OUT && misfit <= REFUSED).sort((p, q) => p.apart - q.apart);
  if (!best || best.apart > ALMOST || !isTipped(best)) return undefined;
  const close = rest.filter((way) => way.apart < best.apart * AHEAD && isTipped(way));
  if (!close.some((way) => differs(way, best))) return best;
  return told && (told === best || close.includes(told)) ? told : undefined;
}

/** How badly positions fit that are lined up exactly. */
export function weightOf(sides: Side[], motions: Motion[]): Weight {
  const weights: Weight[] = [];
  for (let i = 0; i < sides.length; i++) {
    for (let k = i + 1; k < sides.length; k++) {
      weights.push(weighPair(sides[i], sides[k], chain(undo(motions[i]), motions[k]), []));
    }
  }
  return meanOf(weights);
}

function meanOf(weights: Weight[]): Weight {
  const mean = (kind: keyof Weight) => weights.reduce((sum, weight) => sum + weight[kind], 0) / Math.max(1, weights.length);
  return { misfit: mean('misfit'), price: mean('price') };
}

/** Clearly different ways in which b may fit onto a, from trying every turn and from matching landmarks. */
async function findFits(crew: Crew, a: Side, b: Side, [coarse, middling, fine]: number[][], found: Agreement[]): Promise<Pick<Pair, 'fits' | 'hidden'>> {
  const onto = (R: Mat3): Motion => ({ R, t: subtract(a.centre, turn(R, b.centre)) });
  const [e1, e2] = levelAxes(a.up);
  const poor = (tries: Try[]) => Math.min(...tries.map((t) => t.misfit)) > POOR_FIT;
  const improveEach = (starts: Motion[], rounds: number) => crew.all(starts.map((start) => ({ kind: 'improve', a: coarse[0], b: coarse[1], start, rounds }) as const));
  /** Improves all a little, then the promising ones in full. */
  const improveAll = async (starts: Motion[]) => {
    const tries = (await improveEach(starts, FIRST_ROUNDS)).sort((p, q) => p.misfit - q.misfit);
    return improveEach(tries.slice(0, Math.max(FITS * 2, tries.length * PROMISING)).map((t) => t.motion), 8 - FIRST_ROUNDS);
  };
  const turns = Array.from({ length: 360 / TRY_EVERY }, (_, i) => onto(turnAround(a.up, (i * TRY_EVERY * Math.PI) / 180)));
  const upright = await improveEach([...found, ...turns], 8);
  if (poor(upright)) {
    const slid: Motion[] = [];
    for (let angle = 0; angle < 360; angle += TURNS_APART) {
      for (let s = 0; s < SLIDE_TRIES; s++) {
        const { R, t } = onto(turnAround(a.up, (angle * Math.PI) / 180));
        const way = (s * 2 * Math.PI) / SLIDE_TRIES;
        const slide = add(scale(e1, Math.cos(way) * SLIDE_BY * a.reach), scale(e2, Math.sin(way) * SLIDE_BY * a.reach));
        slid.push({ R, t: add(t, slide) });
      }
    }
    upright.push(...(await improveAll(slid)));
  }
  const judgeEach = (motions: Motion[]) => crew.all(motions.map((motion) => ({ kind: 'judge', a: fine[0], b: fine[1], motion }) as const));
  const ranked = async (tries: Try[]) => (await judgeEach(tries.map((t) => t.motion))).map((verdict, i) => ({ motion: tries[i].motion, shown: verdict.shown, ...weigh(verdict, tries[i].motion, found) }));
  const standing = await ranked(upright);
  let tipped: Try[] = [];
  // A cube fits its own outline on any side, so a good shape alone does not prove that it was only turned.
  if (poor(upright) || Math.min(...standing.map((t) => t.strict)) > DOUBTFUL) {
    const tips = Array.from({ length: TIPS }, (_, i) => {
      const way = (i * 2 * Math.PI) / TIPS;
      return turnAround(add(scale(e1, Math.cos(way)), scale(e2, Math.sin(way))), Math.PI / 2);
    });
    tips.push(turnAround(e1, Math.PI));
    const around = Array.from({ length: 360 / TURNS_APART }, (_, i) => turnAround(a.up, (i * TURNS_APART * Math.PI) / 180));
    tipped = await improveAll(tips.flatMap((tip) => around.map((R) => onto(multiply(R, tip)))));
  }
  // Upside down, many things fit into their own outlines, so the two kinds do not compete for a place.
  const over = await ranked(tipped);
  const motions = [...clearlyDifferent(standing), ...clearlyDifferent(over)];
  // Those that share a little fit no better, yet they took every place from the right one of a white case.
  const hidden = clearlyDifferent([...standing, ...over].filter(({ shown }) => shown < SHARED)).filter((motion) => !motions.some((m) => degreesApart(m.R, motion.R) < SAME_TURN + 1));
  const settled = await crew.all(motions.map((start) => ({ kind: 'settle', sides: middling, start: [STILL, start], tries: 140, spread: 0.03, worth: BY_PATTERN }) as const));
  const different: Motion[] = [];
  for (const [, motion] of settled) if (!different.some((m) => degreesApart(m.R, motion.R) < SAME_TURN - 5)) different.push(motion);
  return { fits: (await judgeEach(different)).map(({ alike }, i) => ({ motion: different[i], alike })), hidden };
}

type Try = { motion: Motion; misfit: number };

function clearlyDifferent(tries: (Weight & { motion: Motion })[]): Motion[] {
  const out: Motion[] = [];
  for (const { motion } of tries.sort((p, q) => p.price - q.price)) {
    if (out.length < FITS && !out.some((m) => degreesApart(m.R, motion.R) < SAME_TURN + 1)) out.push(motion);
  }
  return out;
}

/** `known` takes the place of what the patterns say now. */
function weighPair(a: Side, b: Side, r: Motion, found: Agreement[], known?: number): Weight {
  const verdict = judge(a, b, r);
  return weigh({ ...verdict, alike: known ?? verdict.alike }, r, found);
}

/** Shape cannot tell a cube's four turns apart, or a teapot from one upside down; colours, patterns and landmarks can. */
export function weigh({ shape, clash, surelyClash, alike, shown }: Verdict, r: Motion, found: Agreement[]): Weight & { strict: number } {
  const near = found.filter((m) => degreesApart(m.R, r.R) < 12);
  const matches = Math.max(0, ...near.filter(({ printed }) => !printed).map((m) => m.matches));
  // Reflections stay with the room. On a shiny object they match best when it is not turned at all, which proves nothing.
  const [from, to] = MOVED;
  const turned = Math.max(0, Math.min(1, (degreesApart(r.R, STILL.R) - from) / (to - from)));
  const misfit = shape * 1000 + surelyClash * CLASHING - alike * turned * ALIKE - Math.log2(1 + matches / 10);
  const unseen = Math.max(0, UNSEEN * (1 - shown / SHARED) - shape * 1000);
  const strict = misfit + (clash - surelyClash) * CLASHING;
  return { misfit, strict, price: strict + unseen - (near.some(({ printed }) => printed) ? PRINTED : 0) };
}

const same = (a: Motion, b: Motion, { centre, reach }: Side) => degreesApart(a.R, b.R) < SAME_TURN && length(subtract(move(a, centre), move(b, centre))) < reach * 0.2;

type Partial = (Motion | null)[];

/**
 * Grows whole arrangements from the fits between pairs, many at once, so that
 * one wrong pair cannot spoil the rest: the others would contradict it.
 */
async function arrange(count: number, pairs: Pair[], sides: Side[], score: (motions: Partial) => number, beat: () => void | Promise<void>): Promise<Motion[][]> {
  const contradictsPrint = (motions: Partial, k: number, motion: Motion) =>
    pairs.some(({ i: p, k: q, told, fits: [fit] }) => {
      const other = told && (k === q ? motions[p] : k === p && motions[q]);
      return other && !same(chain(undo(k === q ? other : motion), k === q ? motion : other), fit.motion, sides[q]);
    });
  let kept: Partial[] = [Array.from({ length: count }, (_, k) => (k ? null : STILL))];
  for (let step = 1; step < count; step++) {
    const grown: { motions: Partial; score: number }[] = [];
    for (const motions of kept) {
      await beat();
      const added: { k: number; motion: Motion }[] = [];
      for (const pair of pairs) {
        for (const [i, k] of [[pair.i, pair.k], [pair.k, pair.i]]) {
          const from = motions[i];
          if (!from || motions[k]) continue;
          for (const fit of pair.fits) {
            const motion = chain(from, k === pair.k ? fit.motion : undo(fit.motion));
            if (added.some((o) => o.k === k && same(o.motion, motion, sides[k])) || contradictsPrint(motions, k, motion)) continue;
            added.push({ k, motion });
            const next = motions.slice();
            next[k] = motion;
            grown.push({ motions: next, score: score(next) });
          }
        }
      }
    }
    grown.sort((a, b) => a.score - b.score);
    kept = [];
    for (const { motions } of grown) {
      if (kept.length >= ARRANGEMENTS) break;
      const known = kept.some((other) => motions.every((m, k) => !m === !other[k] && (!m || same(m, other[k]!, sides[k]))));
      if (!known) kept.push(motions);
    }
  }
  return kept.slice(0, FINALISTS) as Motion[][];
}
