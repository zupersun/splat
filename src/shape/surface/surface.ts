// Joins the measured depths of all pictures into one closed surface.

import { backing } from './backing';
import type { DepthMap } from './depth';
import { giveBack } from './giveBack';
import { distanceToOutline, ENOUGH_OTHERS, type Grid } from '../grid';
import { lidsOn } from './hollows';
import { betterGuesses, linedUp, type Help } from './guessed';
import { iron } from './iron';
import { MIRROR, ownShare } from './own';
import { keepPieces } from './pieces';
import type { Place } from '../place';
import { refused } from './refused';
import { UNKNOWN, type View } from '../shot';
import { smoothShape, type SmoothShape } from './smoothShape';
import { normalize, positionOf, type Vec3 } from '../vec';

/** How far each cube is from the surface, cut off at -1 (inside) and 1 (outside). */
export interface Solid {
  grid: Grid;
  distance: Float32Array;
  /** Whether what shows on it is the room. */
  isMirror?: boolean;
}

export interface Points {
  count: number;
  /** x, y, z of every point, and which way the surface faces there. */
  at: Float32Array;
  facing: Float32Array;
}

/** Depth differences are cut off here, in reaches. */
const CUT_OFF = 0.08;
/** Share of the votes that must say "inside". Below a half, so that thin parts survive. */
const VOTE = 0.4;
/** What the outlines alone are worth, in clear votes. */
const OUTLINE_VOTE = 0.1;
/**
 * How the rough shapes that are joined are voted on. What joining takes for a match was
 * measured with these, so they do not get what the next two numbers do.
 */
const ROUGH_OUTLINE_VOTE = 0.5;
/**
 * Where a picture is plain, depth is often wrong, and nearly always too far away: a highlight looks
 * like something behind the surface, never before it. With less contrast than 0.04 half of all
 * depths in the test scans were too deep, above 0.08 a fifth. So below that contrast, a picture that
 * says "empty" counts for less, down to the second number. With the full vote, a shiny can had dents
 * on 17% of its surface instead of 13%, and a teapot on 8% instead of 2.5%.
 */
const PLAIN = 0.08;
const PLAIN_VOTE = 0.15;
/**
 * That does not help where every picture is plain. There the smoothest shape that fits print and outlines gets this many
 * clear votes, and the depths next to none: they were too deep on 74% of a shiny white case, and too near on 4%. How much
 * print there must be around a place for the depths to count again, a little and fully.
 */
const SMOOTH_VOTE = 1;
const PLAIN_DEPTHS = 0.02;
const SOME_PRINT = 0.05;
const MUCH_PRINT = 0.25;
/**
 * The smooth shape fills. It may take something away only where the depths call it empty too, by this share of them, a little
 * and fully, or where nobody measured anything. By itself it cut dents into a bulb, whose depths were right.
 */
const MAY_CUT = 0.1;
const DOUBTS = 0.4;
const DENIES = 0.7;
const NOBODY = 0.1;
/** Of all votes, this much more must say "inside" where the smooth shape has its say. */
const STRICTER = 0.05;
/**
 * Where there is no print, guessed depths are worth more than the smooth shape: rounds in which they are laid on the shape
 * so far, what one is worth when all other pictures back it, what the smooth shape is still worth beside so many of them,
 * and how far inside the outline they count, in pixels.
 */
const GUESS_ROUNDS = 3;
const GUESS_VOTE = 0.5;
const SMOOTH_BESIDE = 0.3;
const MANY = 0.5;
const GUESS_INSIDE = -1.5;
/** Contrast is measured this many pixels to each side. */
const CONTRAST_AROUND = 3;
/**
 * A picture knows less and less about what lies further behind the surface it shows. From this far in
 * on, in cut-offs, its vote for "inside" fades. Without that, pictures of its outside made the wall of a
 * mug up to 5 mm thicker.
 */
const BEHIND = 0.2;
/** From this clearness a depth has a full vote. */
const CLEAR = 0.12;
/** What a depth is worth by how many neighbours agree with it. */
const WORTH = [0.05, 0.35, 1];
/** And what is left of that when the camera may be a little off: enough where nobody else measured anything. */
const LOOSE = 0.1;
/** Clear votes after which a cube no longer follows its surroundings. */
const FULL = 4;
const FOLLOW = 1.2;
const FOLLOW_ROUNDS = 15;
/** Times that cubes are put back where an outline is not filled, by how much more each time, and how long the others then follow. */
const FILL_ROUNDS = 2;
const FILL_STEP = 0.05;
const FILL_FOLLOW = 8;
/** Cubes around one that was put back, and how much their own votes still count. */
const DOUBTED = 2;
const DOUBT = 0.1;
/**
 * Pixels from the outline. Outlines of real pictures are a pixel or two off, and
 * filling closer to them than this gave a real cube bumpy edges.
 */
const WELL_INSIDE = -3;
/**
 * Their errors differ from picture to picture, though. So up to this close, what this many pictures
 * miss at about the same place is filled too. With three, a real cube got bumpy edges again.
 */
const NEARLY_INSIDE = -1;
const AGREE_MISSING = 6;
/**
 * There, putting back single cubes left bumps on a real cube's edges. So the surface is
 * pushed out gently instead: so many times, this hard, and each push spread over this many cubes to each side, three times.
 */
const PUSHES = 8;
const PUSH = 4;
const SPREAD = 2;
/** Holes narrower than twice this many cubes are more likely a wrong depth than there, unless they were measured clearly. */
const PIT = 3;
/** Holes are looked for so many times, because closing one may lay bare another. A cube of a lid counts as this sure. */
const LID_ROUNDS = 2;
const LID_HELD = 0.3;
/** Around a strand, such as a lace, fewer cubes than this are part of the object, of the 343 up to three away. Around any wall there are more. */
const STRAND = 65;
/** Lines of sight are looked at in steps of so many cubes. */
const STRIDE = 0.7;
/** Numbers that say where a point is in a picture: how the camera is turned, where it is, its focal length, its middle, and the size. */
const CAMERA = 16;
/** This share of the outlines must allow a cube. */
const OUTLINES_KEEP = 0.9;
/** More pictures than this against it, and a cube is far outside. */
const OUTLINES_AGAINST = 0.12;

/**
 * `fill` puts the surface back where an outline is not filled, and irons it. Not for the
 * rough shapes that are joined: what joining takes for a match was measured without it.
 */
export function joinDepths(maps: DepthMap[], place: Place, grid: Grid, fill = true): Solid {
  return inSteps(joinInSteps(maps, place, grid, inSteps(prepareToJoin(maps.map((m) => m.view), place, grid, fill)).finish())).finish();
}

/** What joining needs to know of the pictures besides their depths. */
export interface Outlined {
  /** Cubes in and right around what the outlines allow. */
  near: Uint8Array;
  /** For every picture, how far each pixel is from the outline. */
  edges: Float32Array[];
  /** See outlineDistance. */
  limit: Float32Array;
  /** See emptyVote. Null without `fill`. */
  emptyVotes: Float32Array[] | null;
}

/** The cameras in one list, CAMERA numbers for each. Safari looks numbers up in there much faster than in objects. */
function camerasOf(views: View[]): Float64Array {
  const out = new Float64Array(views.length * CAMERA);
  views.forEach(({ camera: { R, t, f, cx, cy }, size }, j) => out.set([...R, ...t, f, cx, cy, size], j * CAMERA));
  return out;
}

/** In steps of a few milliseconds, for while the graphics chip measures the depths. */
export function* prepareToJoin(views: View[], place: Place, grid: Grid, fill = true): Generator<void, Outlined> {
  const near = grow(grid.allowed, grid.side, 2);
  const edges: Float32Array[] = [];
  const emptyVotes: Float32Array[] = [];
  for (const view of views) {
    edges.push(distanceToOutline(view));
    if (fill) emptyVotes.push(emptyVote(view));
    yield;
  }
  const limit = yield* outlineDistance(views, edges, place, grid, near, place.reach * CUT_OFF);
  return { near, edges, limit, emptyVotes: fill ? emptyVotes : null };
}

/** Work in steps that can be begun early. `step` says whether there is more to do, and `finish` does all that is left at once. */
export function inSteps<T>(steps: Generator<void, T>): { step(): boolean; finish(): T } {
  let last: IteratorResult<void, T> | undefined;
  const step = () => {
    if (!last?.done) last = steps.next();
    return !last.done;
  };
  return {
    step,
    finish() {
      while (!last?.done) step();
      return last.value;
    },
  };
}

/** Stops between two steps, with null, once `isWanted` says no. Others in this worker get their turn there. */
export async function finishIf<T>(isWanted: () => boolean, steps: Generator<void, T>): Promise<T | null> {
  for (;;) {
    const { done, value } = steps.next();
    if (done) return value;
    await new Promise((resolve) => setTimeout(resolve));
    if (!isWanted()) return null;
  }
}

/** The same as joinDepths, bit by bit, for when it may turn out to be of no use. `help` is used if it is better than the depths. */
export function* joinInSteps(maps: DepthMap[], place: Place, grid: Grid, { near, edges, limit, emptyVotes }: Outlined, help?: Help): Generator<void, Solid> {
  const { side } = grid;
  const fill = !!emptyVotes;
  const cutOff = place.reach * CUT_OFF;
  const views = maps.map((m) => m.view);
  const { voted, held } = vote(maps, limit, grid, near, cutOff, emptyVotes);
  const inner = within(near, side);
  const allowed = new Uint8Array(limit.length);
  for (let j = 0; j < limit.length; j++) allowed[j] = limit[j] < 0 ? 1 : 0;
  const possible = boxAround(allowed, side, 0);
  const box = boxAround(near, side, 1);
  const settle = (from: Float32Array, rounds: number) => {
    const followed = follow(from, voted, held, inner, side, rounds);
    const distance = smooth(followed, side, box);
    for (let j = 0; j < distance.length; j++) distance[j] = Math.max(distance[j], limit[j]);
    return { followed, distance };
  };
  let { followed, distance } = settle(voted, FOLLOW_ROUNDS);
  let isMirror = false;
  if (fill) yield;
  if (emptyVotes) {
    // The same again, with the smooth shape having a say where there is no print, and that wherever the pictures do not mind.
    const measured = distance;
    const [depthsSay, depthsHold] = [voted.slice(), held.slice()];
    // What shows on a mirror is the room. That has contrast but is no print, and its depth is not that of the mirror.
    isMirror = (ownShare(pointsOn({ grid, distance: measured }, 1), maps, place.reach) ?? 1) < MIRROR;
    const contrast = isMirror ? emptyVotes.map(({ length }) => new Float32Array(length).fill(PLAIN_VOTE)) : emptyVotes;
    const guesses = help && !isMirror ? betterGuesses(help, maps, edges, place) : null;
    const shape = smoothShape(maps, contrast, edges, grid);
    yield;
    if (guesses) shape.print.fill(0); // What passes for print there is mostly a reflection.
    const again = vote(maps, limit, grid, near, cutOff, contrast, shape, undefined, isMirror ? undefined : { voted, held });
    voted.set(again.voted);
    held.set(again.held);
    ({ followed, distance } = settle(voted, FOLLOW_ROUNDS));
    yield;
    for (let round = 0; guesses && round < GUESS_ROUNDS; round++) {
      const depths = linedUp(guesses, views, edges, round ? distance : shape.distance, grid, place.reach);
      const helped = vote(maps, limit, grid, near, cutOff, contrast, shape, { depths, edges, backed: backing(depths, views, place.reach) });
      voted.set(helped.voted);
      held.set(helped.held);
      ({ followed, distance } = settle(voted, FOLLOW_ROUNDS));
      yield;
    }
    if (guesses) {
      const seen = edges.map((away, j) => pixelsWithin(away, WELL_INSIDE, views[j]));
      const lost = missedBy(distance, limit, views, seen, views.map(({ size }) => new Int32Array(size * size).fill(-1)), grid, AGREE_MISSING, possible);
      if (lost.size) {
        giveBack({ voted, held }, again, lost, side);
        ({ followed, distance } = settle(voted, FOLLOW_ROUNDS));
      }
      yield;
    }
    // The depths are no judges of guesses that are better than them.
    const back = guesses ? new Uint8Array(distance.length) : refused(measured, distance, views, grid, grid.cell / cutOff, isMirror ? { maps, reach: place.reach } : undefined);
    let any = false;
    for (let j = 0; j < back.length; j++) {
      if (!back[j]) continue;
      any = true;
      voted[j] = depthsSay[j];
      held[j] = depthsHold[j];
    }
    if (any) ({ followed, distance } = settle(voted, FOLLOW_ROUNDS));
    yield;
  }
  for (let round = 0; fill && round < LID_ROUNDS; round++) {
    const lids = lidsOn(distance, limit, views, grid, grid.cell / cutOff);
    if (!lids.size) break;
    lids.forEach((at, j) => {
      voted[j] = followed[j] = at;
      held[j] = LID_HELD;
    });
    ({ followed, distance } = settle(followed, FILL_FOLLOW));
    yield;
  }
  const hits = views.map(({ size }) => new Int32Array(size * size).fill(-1));
  const putBack = new Set<number>();
  // Loose ones would put back what only seems to be missing, as horns on the lid of a jar.
  const pixelsOf = (most: number) => edges.map((away, j) => (maps[j].loose ? new Int32Array(0) : pixelsWithin(away, most, views[j])));
  const inside = pixelsOf(WELL_INSIDE);
  for (let round = 0; fill && round < FILL_ROUNDS; round++) {
    const missed = missedBy(distance, limit, views, inside.map((list) => list.slice()), hits, grid, 1, possible);
    if (!round) for (const j of pitsIn(distance, limit, held, side)) missed.add(j);
    if (!missed.size) break;
    for (const j of missed) {
      voted[j] = Math.min(voted[j], limit[j]) - Math.max(0, distance[j]) - FILL_STEP;
    }
    // What cut into the object there is wrong about its surroundings too, so those take after the cubes put back.
    const [row, layer] = [side, side * side];
    for (const j of missed) {
      for (let c = -DOUBTED; c <= DOUBTED; c++) {
        for (let b = -DOUBTED; b <= DOUBTED; b++) for (let a = -DOUBTED; a <= DOUBTED; a++) held[j + c * layer + b * row + a] = Math.min(held[j + c * layer + b * row + a], DOUBT);
      }
    }
    for (const j of missed) putBack.add(j);
    for (const j of putBack) held[j] = 1;
    ({ followed, distance } = settle(followed, FILL_FOLLOW));
    yield;
  }
  // A push only ever adds to the object, so a line that hits it once is not looked at again.
  const open = pixelsOf(NEARLY_INSIDE);
  for (let round = 0; fill && round < PUSHES; round++) {
    const missed = missedBy(distance, limit, views, open, hits, grid, AGREE_MISSING, possible);
    if (!missed.size) break;
    const push = new Float32Array(distance.length);
    for (const j of missed) push[j] = PUSH * (Math.max(0, distance[j]) + FILL_STEP);
    evenOut(push, side, boxAround(push, side, 3 * SPREAD));
    for (let j = 0; j < push.length; j++) if (push[j]) distance[j] = Math.max(limit[j], distance[j] - push[j]);
    yield;
  }
  if (fill) {
    // Ironing takes strands away. They stay as they are.
    const strands = strandsIn(distance, side);
    const ironed = iron(distance, held, views, edges, grid, grid.cell / cutOff);
    for (let j = 0; j < ironed.length; j++) ironed[j] = strands[j] ? distance[j] : Math.max(ironed[j], limit[j]);
    const even = smooth(ironed, side, box);
    for (let j = 0; j < even.length; j++) if (!strands[j]) distance[j] = even[j];
  }
  keepPieces(distance, views, grid);
  return { grid, distance, isMirror };
}

// The functions below go through millions of cubes, pixels and points. They make
// and take apart no lists (`const [a, b] = …`) in there, because in Safari that
// took longer than the calculation.

/** For every cube, how far it is from the surface as the pictures see it, and how sure they are. `emptyVotes` are for the final surface. */
function vote(maps: DepthMap[], limit: Float32Array, { side, cell, origin }: Grid, near: Uint8Array, cutOff: number, emptyVotes: Float32Array[] | null, smooth: SmoothShape | null = null, guessed?: { depths: Float32Array[]; edges: Float32Array[]; backed: Float32Array[] }, before?: { voted: Float32Array; held: Float32Array }): { voted: Float32Array; held: Float32Array } {
  const voted = new Float32Array(side ** 3).fill(1);
  const held = new Float32Array(side ** 3).fill(1);
  const says = new Float64Array(2 * maps.length + 2);
  const worths = new Float64Array(2 * maps.length + 2);
  const outlineVote = emptyVotes ? OUTLINE_VOTE : ROUGH_OUTLINE_VOTE;
  // Everything that is asked for each cube and picture lies in one row.
  const cameras = camerasOf(maps.map(({ view }) => view));
  let i = 0;
  for (let c = 0; c < side; c++) {
    const z = origin[2] + (c + 0.5) * cell;
    for (let b = 0; b < side; b++) {
      const y = origin[1] + (b + 0.5) * cell;
      for (let a = 0; a < side; a++, i++) {
        if (!near[i]) continue;
        const x = origin[0] + (a + 0.5) * cell;
        says[0] = limit[i];
        worths[0] = outlineVote;
        let n = 1;
        let sum = 0;
        const plain = smooth ? 1 - Math.max(0, Math.min(1, (smooth.print[i] - SOME_PRINT) / (MUCH_PRINT - SOME_PRINT))) : 0;
        if (before && !plain) {
          voted[i] = before.voted[i];
          held[i] = before.held[i];
          continue;
        }
        const least = 1 - plain * (1 - PLAIN_DEPTHS);
        let empty = 0;
        let full = 0;
        let guesses = 0;
        for (let j = 0; j < maps.length; j++) {
          const k = j * CAMERA;
          const d = cameras[k + 6] * x + cameras[k + 7] * y + cameras[k + 8] * z + cameras[k + 11];
          const u = (cameras[k + 12] * (cameras[k] * x + cameras[k + 1] * y + cameras[k + 2] * z + cameras[k + 9])) / d + cameras[k + 13];
          const v = (cameras[k + 12] * (cameras[k + 3] * x + cameras[k + 4] * y + cameras[k + 5] * z + cameras[k + 10])) / d + cameras[k + 14];
          const size = cameras[k + 15];
          if (!(u >= 0 && v >= 0 && u < size && v < size)) continue;
          const { depth, clear, agree, loose } = maps[j];
          const q = (v | 0) * size + (u | 0);
          if (guessed && plain && guessed.depths[j][q] && guessed.edges[j][q] < GUESS_INSIDE) {
            const guess = (guessed.depths[j][q] - d) / cutOff;
            const worth = GUESS_VOTE * guessed.backed[j][q] ** 2 * plain * Math.min(1, (1 + guess) / (1 - BEHIND));
            if (worth >= 0.004) {
              n = insert(says, worths, n, Math.min(1, guess), worth);
              sum += worth;
              guesses += worth;
            }
          }
          if (!depth[q]) continue;
          const say = (depth[q] - d) / cutOff;
          if (say < -1) continue; // Hidden behind the surface: this picture cannot tell.
          const sure = Math.min(1, clear[q] / CLEAR);
          let worth = sure * sure * WORTH[Math.min(2, agree[q])] * (loose ? LOOSE : 1);
          if (emptyVotes && smooth) {
            if (say > 0) empty += worth;
            else full += worth;
            worth *= Math.max(least, (emptyVotes[j][q] - PLAIN_VOTE) / (1 - PLAIN_VOTE));
          }
          if (emptyVotes && say > 0) worth *= emptyVotes[j][q];
          else if (emptyVotes && say < -BEHIND) worth *= (1 + say) / (1 - BEHIND);
          if (worth < 0.004) continue;
          n = insert(says, worths, n, Math.min(1, say), worth);
          sum += worth;
        }
        if (smooth && plain) {
          const at = Math.max(limit[i], Math.min(1, (smooth.distance[i] * cell) / cutOff));
          const denied = Math.max(0, Math.min(1, ((empty + NOBODY) / (empty + full + NOBODY) - DOUBTS) / (DENIES - DOUBTS)));
          const worth = SMOOTH_VOTE * (guesses > MANY ? SMOOTH_BESIDE : 1) * plain * (at > 0 ? MAY_CUT + (1 - MAY_CUT) * denied : 1);
          n = insert(says, worths, n, Math.max(-1, at), worth);
          sum += worth;
        }
        const enough = (sum + outlineVote) * (VOTE + STRICTER * plain);
        let counted = 0;
        let last = 0;
        while ((counted += worths[last]) < enough && last < n - 1) last++;
        voted[i] = says[last];
        held[i] = Math.min(1, sum / FULL);
      }
    }
  }
  return { voted, held };
}

/** What it is worth when a picture says "empty", for every pixel: less on plain areas. */
function emptyVote({ size, rgb, outline }: View): Float32Array {
  // The sums over everything above and to the left of a corner give the sum over any square at once.
  const wide = size + 1;
  const sums = new Float64Array(wide * wide);
  const squares = new Float64Array(wide * wide);
  const counts = new Float64Array(wide * wide);
  for (let y = 0; y < size; y++) {
    let sum = 0;
    let square = 0;
    let count = 0;
    for (let x = 0; x < size; x++) {
      const q = y * size + x;
      if (outline[q] >= 128) {
        const grey = (rgb[q * 3] * 0.3 + rgb[q * 3 + 1] * 0.5 + rgb[q * 3 + 2] * 0.2) / 255;
        sum += grey;
        square += grey * grey;
        count++;
      }
      const i = (y + 1) * wide + x + 1;
      sums[i] = sums[i - wide] + sum;
      squares[i] = squares[i - wide] + square;
      counts[i] = counts[i - wide] + count;
    }
  }
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const top = Math.max(0, y - CONTRAST_AROUND) * wide;
    const bottom = Math.min(size, y + CONTRAST_AROUND + 1) * wide;
    for (let x = 0; x < size; x++) {
      if (outline[y * size + x] < 128) continue;
      const left = Math.max(0, x - CONTRAST_AROUND);
      const right = Math.min(size, x + CONTRAST_AROUND + 1);
      const count = counts[bottom + right] - counts[top + right] - counts[bottom + left] + counts[top + left];
      const mean = (sums[bottom + right] - sums[top + right] - sums[bottom + left] + sums[top + left]) / count;
      const square = (squares[bottom + right] - squares[top + right] - squares[bottom + left] + squares[top + left]) / count;
      // The little that is added keeps noise in the dark from counting as contrast.
      const contrast = Math.sqrt(Math.max(0, square - mean * mean)) / (mean + 0.05);
      out[y * size + x] = Math.max(PLAIN_VOTE, Math.min(1, contrast / PLAIN));
    }
  }
  return out;
}

/** Puts a vote in its place among the `n` there are, sorted by what they say. Returns how many there are now. */
function insert(says: Float64Array, worths: Float64Array, n: number, say: number, worth: number): number {
  let to = n;
  for (; to > 0 && says[to - 1] > say; to--) {
    says[to] = says[to - 1];
    worths[to] = worths[to - 1];
  }
  says[to] = say;
  worths[to] = worth;
  return n + 1;
}

/**
 * The pixels at most `most` away from the outline. Inside it, that is below zero. Not those past the
 * end of the picture: nobody knows of an object there, and filling them put scraps beside a bottle.
 */
function pixelsWithin(away: Float32Array, most: number, { outline }: View): Int32Array {
  const out: number[] = [];
  away.forEach((d, q) => d <= most && outline[q] !== UNKNOWN && out.push(q));
  return Int32Array.from(out);
}

/**
 * On plain or shiny areas wrong depths can cut into the object. But whatever
 * is inside an outline hits the object somewhere along its line of sight. For
 * every line that does not, this gives the cube that is nearest to being part of it,
 * if `agree` pictures miss something around there. `pixels` are the lines to look
 * at, for every picture. Those that do hit the object are taken out, and `hits`
 * remembers where they did. They mostly do so again in the next round.
 */
function missedBy(distance: Float32Array, limit: Float32Array, views: View[], pixels: Int32Array[], hits: Int32Array[], { side, cell, origin }: Grid, agree: number, box: Box): Set<number> {
  const missed = new Set<number>();
  /** Around every such cube: how many pictures miss something, and the last one that did. */
  const count = new Uint8Array(side ** 3);
  const last = new Uint8Array(side ** 3);
  views.forEach((view, j) => {
    const along = line(view.camera, origin, cell, box);
    pixels[j] = pixels[j].filter((q) => {
      const at = nearestOnLine(distance, limit, side, along, view, q, hits[j]);
      if (at < 0) return false;
      missed.add(at);
      for (let c = -1; agree > 1 && c <= 1; c++) {
        for (let b = -1; b <= 1; b++) {
          for (let a = -1; a <= 1; a++) {
            const i = at + (c * side + b) * side + a;
            if (i < 0 || i >= count.length || last[i] === j + 1) continue;
            last[i] = j + 1;
            count[i]++;
          }
        }
      }
      return true;
    });
  });
  if (agree > 1) for (const i of missed) if (count[i] < agree) missed.delete(i);
  return missed;
}

/**
 * The cubes in narrow holes: those that no ball beside the object can reach. A highlight
 * or a plain spot often gives a few pictures the same wrong depth, which bores into the object.
 */
function pitsIn(distance: Float32Array, limit: Float32Array, held: Float32Array, side: number): number[] {
  const ball: number[] = [];
  for (let c = -PIT; c <= PIT; c++) {
    for (let b = -PIT; b <= PIT; b++) {
      for (let a = -PIT; a <= PIT; a++) if (a * a + b * b + c * c <= (PIT + 0.3) ** 2) ball.push((c * side + b) * side + a);
    }
  }
  const around = [1, -1, side, -side, side * side, -side * side];
  const from = PIT * (side * side + side + 1);
  const to = distance.length - from;
  const near = new Uint8Array(distance.length);
  const stamp = (marked: Uint8Array, i: number) => { for (let k = 0; k < ball.length; k++) marked[i + ball[k]] = 1; };
  const touches = (i: number, is: (j: number) => boolean) => {
    for (let k = 0; k < 6; k++) if (is(i + around[k])) return true;
    return false;
  };
  const isFree = (i: number) => distance[i] >= 0;
  const isOpen = (i: number) => distance[i] >= 0 && !near[i];
  for (let i = from; i < to; i++) if (distance[i] < 0 && touches(i, isFree)) stamp(near, i);
  const reached = new Uint8Array(distance.length);
  for (let i = from; i < to; i++) if (near[i] && distance[i] >= 0 && touches(i, isOpen)) stamp(reached, i);
  const pits: number[] = [];
  for (let i = from; i < to; i++) if (near[i] && !reached[i] && distance[i] >= 0 && limit[i] < 0 && held[i] < 1) pits.push(i);
  return pits;
}

/** The cubes along strands: parts so thin that no block of 3 x 3 x 3 cubes fits into them, and with little else around. */
export function strandsIn(distance: Float32Array, side: number): Uint8Array {
  const layer = side * side;
  const inside = new Uint8Array(distance.length);
  for (let i = 0; i < inside.length; i++) inside[i] = distance[i] < 0 ? 1 : 0;
  // The middles of all blocks that fit.
  let thick = inside;
  for (const step of [1, side, layer]) {
    const next = new Uint8Array(inside.length);
    for (let i = layer; i < next.length - layer; i++) next[i] = thick[i] & thick[i - step] & thick[i + step];
    thick = next;
  }
  // Then the blocks themselves, and the cubes right beside them, such as on a rounded edge.
  for (const step of [1, side, layer]) {
    const next = new Uint8Array(inside.length);
    for (let i = 2 * layer; i < next.length - 2 * layer; i++) next[i] = thick[i] | thick[i - step] | thick[i + step] | thick[i - 2 * step] | thick[i + 2 * step];
    thick = next;
  }
  const strands = new Uint8Array(inside.length);
  for (let i = 3 * (layer + side + 1); i < inside.length - 3 * (layer + side + 1); i++) {
    if (!inside[i] || thick[i]) continue;
    let around = 0;
    for (let c = -3; c <= 3; c++) {
      for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) around += inside[i + c * layer + b * side + a];
    }
    if (around < STRAND) strands[i] = 1;
  }
  return grow(strands, side, 3);
}

/** A camera as the lines of sight from it need it: counted in cubes from the corner of the grid. */
interface Lines {
  from: Vec3;
  cell: number;
  /** What holds all cubes that may be part of the object. Nothing outside of it needs a look. */
  box: Box;
}
const line = (camera: View['camera'], origin: Vec3, cell: number, box: Box): Lines => ({ from: positionOf(camera).map((v, k) => (v - origin[k]) / cell) as Vec3, cell, box });

/** Along the line of sight through a pixel, the cube that is nearest to being part of the object. -1 when one is, or none may be. */
function nearestOnLine(distance: Float32Array, limit: Float32Array, side: number, { from, cell, box: { low, high } }: Lines, { camera: { R, f, cx, cy }, size }: View, q: number, hits: Int32Array): number {
  if (hits[q] >= 0 && distance[hits[q]] < 0) return -1;
  const x = ((q % size) + 0.5 - cx) / f;
  const y = (Math.floor(q / size) + 0.5 - cy) / f;
  const vx = R[0] * x + R[3] * y + R[6];
  const vy = R[1] * x + R[4] * y + R[7];
  const vz = R[2] * x + R[5] * y + R[8];
  const shrink = 1 / (Math.sqrt(vx * vx + vy * vy + vz * vz) * cell);
  const wx = vx * shrink;
  const wy = vy * shrink;
  const wz = vz * shrink;
  const ox = from[0];
  const oy = from[1];
  const oz = from[2];
  // Where the line enters and leaves the grid.
  const start = Math.max(0, Math.min(-ox / wx, (side - ox) / wx), Math.min(-oy / wy, (side - oy) / wy), Math.min(-oz / wz, (side - oz) / wz));
  const end = Math.min(Math.max(-ox / wx, (side - ox) / wx), Math.max(-oy / wy, (side - oy) / wy), Math.max(-oz / wz, (side - oz) / wz));
  const step = cell * STRIDE;
  // Where it enters and leaves the box, with a step to spare.
  const near = Math.max(Math.min((low[0] - ox) / wx, (high[0] + 1 - ox) / wx), Math.min((low[1] - oy) / wy, (high[1] + 1 - oy) / wy), Math.min((low[2] - oz) / wz, (high[2] + 1 - oz) / wz)) - step;
  const far = Math.min(end, Math.max((low[0] - ox) / wx, (high[0] + 1 - ox) / wx) + step, Math.max((low[1] - oy) / wy, (high[1] + 1 - oy) / wy) + step, Math.max((low[2] - oz) / wz, (high[2] + 1 - oz) / wz) + step);
  let best = Infinity;
  let at = -1;
  let t = start + step / 2;
  while (t < near) t += step;
  for (; t < far; t += step) {
    const a = Math.floor(ox + wx * t);
    const b = Math.floor(oy + wy * t);
    const c = Math.floor(oz + wz * t);
    if (a < 0 || b < 0 || c < 0 || a >= side || b >= side || c >= side) continue;
    const i = (c * side + b) * side + a;
    if (distance[i] < best && limit[i] < 0) {
      best = distance[i];
      at = i;
      if (best < 0) {
        hits[q] = i;
        return -1;
      }
    }
  }
  return at;
}

/** The lowest and highest cube along each axis. */
type Box = { low: Vec3; high: Vec3 };

/** What holds all cubes with a value, and `more` around them. */
function boxAround(values: ArrayLike<number>, side: number, more: number): Box {
  const [low, high]: Vec3[] = [[side, side, side], [-1, -1, -1]];
  for (let z = 0, i = 0; z < side; z++) {
    for (let y = 0; y < side; y++) {
      for (let x = 0; x < side; x++, i++) {
        if (!values[i]) continue;
        if (x < low[0]) low[0] = x;
        if (x > high[0]) high[0] = x;
        if (y < low[1]) low[1] = y;
        if (y > high[1]) high[1] = y;
        if (z < low[2]) low[2] = z;
        high[2] = z;
      }
    }
  }
  return { low: low.map((v) => Math.max(0, v - more)) as Vec3, high: high.map((v) => Math.min(side - 1, v + more)) as Vec3 };
}

/** Spreads values over the cubes around them: three running averages along every axis. `box` must have room for what spreads. */
function evenOut(values: Float32Array, side: number, { low, high }: Box): void {
  const strides = [1, side, side * side];
  const line = new Float32Array(side);
  const next = new Float32Array(side);
  for (let axis = 0; axis < 3; axis++) {
    const [stride, u, v] = [strides[axis], (axis + 1) % 3, (axis + 2) % 3];
    for (let b = low[v]; b <= high[v]; b++) {
      for (let a = low[u]; a <= high[u]; a++) evenLine(values, a * strides[u] + b * strides[v], stride, low[axis], high[axis], line, next);
    }
  }
}

/** The same for one line of cubes. `line` and `next` are room to work in. */
function evenLine(values: Float32Array, start: number, stride: number, from: number, to: number, line: Float32Array, next: Float32Array): void {
  const width = 2 * SPREAD + 1;
  let any = false;
  for (let i = from; i <= to; i++) {
    const value = values[start + i * stride];
    line[i] = value;
    if (value !== 0) any = true;
  }
  if (!any) return;
  for (let time = 0; time < 3; time++) {
    let sum = 0;
    for (let i = from; i < from + SPREAD; i++) sum += line[i];
    for (let i = from; i <= to; i++) {
      if (i + SPREAD <= to) sum += line[i + SPREAD];
      next[i] = sum / width;
      if (i - SPREAD >= from) sum -= line[i - SPREAD];
    }
    const done = next;
    next = line;
    line = done;
  }
  for (let i = from; i <= to; i++) values[start + i * stride] = line[i];
}

/** Marks everything within `steps` cubes along an axis. */
export function grow(marked: Uint8Array, side: number, steps: number): Uint8Array {
  const out = marked.slice();
  for (let i = 0; i < marked.length; i++) {
    if (!marked[i]) continue;
    for (const stride of [1, side, side * side]) {
      for (let s = 1; s <= steps; s++) {
        if (i + s * stride < out.length) out[i + s * stride] = 1;
        if (i - s * stride >= 0) out[i - s * stride] = 1;
      }
    }
  }
  return out;
}

/** Layers of cubes that are looked at in one step. */
const LAYERS = 8;

/** How far each cube is from where the outlines and the table end the object. */
function* outlineDistance(views: View[], edges: Float32Array[], { up, floor }: Place, { side, cell, origin }: Grid, near: Uint8Array, cutOff: number): Generator<void, Float32Array> {
  const out = new Float32Array(side ** 3).fill(1);
  /** The largest so far, largest first. No more are needed to tell what most of them allow. */
  const largest = new Float64Array(views.length + 1);
  const most = overlooked(views.length) + 1;
  const mayBeAgainst = Math.max(views.length > ENOUGH_OTHERS ? 1 : 0, views.length * OUTLINES_AGAINST);
  const cameras = camerasOf(views);
  // Not a part of the steps themselves, because browsers are slower at going through millions of cubes there.
  const look = (c: number) => {
    let i = c * side * side;
    const z = origin[2] + (c + 0.5) * cell;
    for (let b = 0; b < side; b++) {
      const y = origin[1] + (b + 0.5) * cell;
      for (let a = 0; a < side; a++, i++) {
        if (!near[i]) continue;
        const x = origin[0] + (a + 0.5) * cell;
        let count = 0;
        let against = 0;
        for (let j = 0; j < views.length && against <= mayBeAgainst; j++) {
          const k = j * CAMERA;
          const d = cameras[k + 6] * x + cameras[k + 7] * y + cameras[k + 8] * z + cameras[k + 11];
          const f = cameras[k + 12];
          const size = cameras[k + 15];
          const u = (f * (cameras[k] * x + cameras[k + 1] * y + cameras[k + 2] * z + cameras[k + 9])) / d + cameras[k + 13] - 0.5;
          const v = (f * (cameras[k + 3] * x + cameras[k + 4] * y + cameras[k + 5] * z + cameras[k + 10])) / d + cameras[k + 14] - 0.5;
          if (u < 0.5 || v < 0.5 || u >= size - 1.5 || v >= size - 1.5) continue;
          const away = (between(edges[j], size, u, v) * d) / f / cutOff;
          if (away > 1) against++;
          let to = Math.min(count++, most);
          for (; to > 0 && largest[to - 1] < away; to--) largest[to] = largest[to - 1];
          largest[to] = away;
        }
        if (against <= mayBeAgainst && count >= 3) out[i] = Math.max(-1, Math.min(1, largest[overlooked(count)]));
        if (floor !== null) out[i] = Math.max(out[i], Math.min(1, (floor - up[0] * x - up[1] * y - up[2] * z) / cutOff));
      }
    }
  };
  for (let c = 0; c < side; c++) {
    look(c);
    if (c % LAYERS === LAYERS - 1) yield;
  }
  return out;
}

/** Of `count` outlines, so many may be against a cube that still counts as allowed. */
const overlooked = (count: number) => count - 1 - Math.floor(OUTLINES_KEEP * (count - 1));

function between(values: Float32Array, size: number, u: number, v: number): number {
  const i = Math.floor(v) * size + Math.floor(u);
  const fx = u - Math.floor(u);
  const fy = v - Math.floor(v);
  return (values[i] * (1 - fx) + values[i + 1] * fx) * (1 - fy) + (values[i + size] * (1 - fx) + values[i + size + 1] * fx) * fy;
}

/** The marked cubes that have neighbours on all sides. */
function within(near: Uint8Array, side: number): Int32Array {
  const inner: number[] = [];
  for (let z = 1; z < side - 1; z++) {
    for (let y = 1; y < side - 1; y++) {
      for (let x = 1, i = (z * side + y) * side + 1; x < side - 1; x++, i++) if (near[i]) inner.push(i);
    }
  }
  return Int32Array.from(inner);
}

/** Cubes with clear votes stay; the others take after their neighbours. */
function follow(from: Float32Array, voted: Float32Array, held: Float32Array, inner: Int32Array, side: number, rounds: number): Float32Array {
  let now: Float32Array = from.slice();
  let next: Float32Array = from.slice();
  const row = side;
  const layer = side * side;
  for (let round = 0; round < rounds; round++) {
    for (let n = 0; n < inner.length; n++) {
      const i = inner[n];
      const around = (now[i - 1] + now[i + 1] + now[i - row] + now[i + row] + now[i - layer] + now[i + layer]) / 6;
      const hold = held[i] + 0.02;
      next[i] = (hold * voted[i] + FOLLOW * around) / (hold + FOLLOW);
    }
    const other = now;
    now = next;
    next = other;
  }
  return now;
}

/** Averages every cube with its neighbours. Outside `box` all values must be the same. */
function smooth(values: Float32Array, side: number, { low, high }: Box): Float32Array {
  let now = values;
  let next: Float32Array = values.slice();
  for (const stride of [1, side, side * side]) {
    for (let z = low[2]; z <= high[2]; z++) {
      for (let y = low[1]; y <= high[1]; y++) {
        const row = (z * side + y) * side;
        const to = Math.min(row + high[0] + 1, now.length - stride);
        for (let i = Math.max(row + low[0], stride); i < to; i++) next[i] = 0.25 * now[i - stride] + 0.5 * now[i] + 0.25 * now[i + stride];
      }
    }
    const done = next;
    next = now === values ? values.slice() : now;
    now = done;
  }
  return now;
}

/** One point for every small cube the surface passes through, `finer` of them along each side of a cube of the grid. */
export function pointsOn(solid: Solid, finer: number, only?: Set<number>): Points {
  const { grid: { side }, distance } = solid;
  const at: number[] = [];
  const facing: number[] = [];
  const corner = new Float32Array(8);
  for (let z = 0; z < side - 1; z++) {
    for (let y = 0; y < side - 1; y++) {
      for (let x = 0; x < side - 1; x++) {
        if (!crossed(distance, (z * side + y) * side + x, side) || (only && !only.has((z * side + y) * side + x))) continue;
        for (let c = 0; c < finer; c++) {
          for (let b = 0; b < finer; b++) for (let a = 0; a < finer; a++) pointIn(solid, x + a / finer, y + b / finer, z + c / finer, finer, corner, at, facing);
        }
      }
    }
  }
  return { count: at.length / 3, at: Float32Array.from(at), facing: Float32Array.from(facing) };
}

/** Whether the surface passes between the eight cubes from `i` on. */
function crossed(distance: Float32Array, i: number, side: number): boolean {
  const inside = distance[i] < 0;
  const j = i + side * side;
  return (
    distance[i + 1] < 0 !== inside || distance[i + side] < 0 !== inside || distance[i + side + 1] < 0 !== inside ||
    distance[j] < 0 !== inside || distance[j + 1] < 0 !== inside || distance[j + side] < 0 !== inside || distance[j + side + 1] < 0 !== inside
  );
}

/** Which way the surface faces is measured this far to each side, in cubes. */
const TO_SIDE = 0.75;

/** Adds the point in the middle of where the surface passes through one small cube, if it does. Places are counted in cubes of the grid. */
function pointIn({ grid: { side, cell, origin }, distance }: Solid, x: number, y: number, z: number, finer: number, corner: Float32Array, at: number[], facing: number[]): void {
  let inside = 0;
  for (let k = 0; k < 8; k++) {
    corner[k] = valueAt(distance, side, x + (k & 1) / finer, y + ((k >> 1) & 1) / finer, z + (k >> 2) / finer);
    if (corner[k] < 0) inside++;
  }
  if (inside === 0 || inside === 8) return;
  let px = 0;
  let py = 0;
  let pz = 0;
  let count = 0;
  for (let a = 0; a < 8; a++) {
    for (let bit = 1; bit < 8; bit *= 2) {
      const b = a | bit;
      if (b === a || corner[a] < 0 === corner[b] < 0) continue;
      const share = corner[a] / (corner[a] - corner[b]);
      px += (a & 1) + (bit === 1 ? share : 0);
      py += ((a >> 1) & 1) + (bit === 2 ? share : 0);
      pz += (a >> 2) + (bit === 4 ? share : 0);
      count++;
    }
  }
  const qx = x + px / count / finer;
  const qy = y + py / count / finer;
  const qz = z + pz / count / finer;
  const slope = normalize([
    valueAt(distance, side, qx + TO_SIDE, qy, qz) - valueAt(distance, side, qx - TO_SIDE, qy, qz) + 1e-9,
    valueAt(distance, side, qx, qy + TO_SIDE, qz) - valueAt(distance, side, qx, qy - TO_SIDE, qz),
    valueAt(distance, side, qx, qy, qz + TO_SIDE) - valueAt(distance, side, qx, qy, qz - TO_SIDE),
  ]);
  at.push(origin[0] + (qx + 0.5) * cell, origin[1] + (qy + 0.5) * cell, origin[2] + (qz + 0.5) * cell);
  facing.push(slope[0], slope[1], slope[2]);
}

/** Between the cubes' own values. */
function valueAt(distance: Float32Array, side: number, x: number, y: number, z: number): number {
  const most = side - 1.001;
  const u = Math.max(0, Math.min(most, x));
  const v = Math.max(0, Math.min(most, y));
  const w = Math.max(0, Math.min(most, z));
  const a = u | 0;
  const b = v | 0;
  const c = w | 0;
  const fx = u - a;
  const fy = v - b;
  const fz = w - c;
  const i = (c * side + b) * side + a;
  const j = i + side * side;
  const near = (distance[i] * (1 - fx) + distance[i + 1] * fx) * (1 - fy) + (distance[i + side] * (1 - fx) + distance[i + side + 1] * fx) * fy;
  const far = (distance[j] * (1 - fx) + distance[j + 1] * fx) * (1 - fy) + (distance[j + side] * (1 - fx) + distance[j + side + 1] * fx) * fy;
  return near * (1 - fz) + far * fz;
}

/** Whether a place is inside the object. */
export function isInside({ grid: { side, cell, origin }, distance }: Solid, x: number, y: number, z: number): boolean {
  const [a, b, c] = [Math.floor((x - origin[0]) / cell), Math.floor((y - origin[1]) / cell), Math.floor((z - origin[2]) / cell)];
  return Math.min(a, b, c) >= 0 && Math.max(a, b, c) < side && distance[(c * side + b) * side + a] < 0;
}
