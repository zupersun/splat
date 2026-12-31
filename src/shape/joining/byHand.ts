// When the phone stays in one spot and a hand turns the object, no resting position
// has a shape of its own to be joined by. Two pictures of a cube say little about how
// deep it is. All positions together say a lot, as if the phone had gone round, once it
// is known how the object was turned between them. That is found here.
//
// The outlines that are known leave a space for the object. A further position is tried
// at every turn on the table: its own outlines cut that space, and where nothing is left
// although a picture shows the object, the turn is wrong. What shows in both has to have
// the same colours. One position is added after the other, in the order of filming,
// because each turn leaves something in view of what was seen before. The first ones are
// hardly surer than chance, so nothing is believed until all of them are together: then
// the outlines of a position have to agree with the others, it has to fit better than
// turned otherwise, and most have to do so clearly.

import { outlinesApart } from './check';
import type { DepthMap } from '../surface/depth';
import { spread, type Middle } from './fit';
import { skinOf } from './inTurn';
import { viewOf, type Shot, type View } from '../shot';
import { closeBy, gist, mostlyFilmed, newlyShown, waysOver } from './strays';
import { lineUpOutlines } from './touching';
import { add, chain, degreesApart, dot, levelAxes, move, multiply, normalize, percentile, positionOf, scale, STILL, subtract, transpose, turn, turnAround, undo, type Motion, type Vec3 } from '../vec';

type Place = Middle & { floor: number | null };

export interface ByHand {
  /** Pictures of the position that the others are laid over, and depths measured in the first of them. */
  known: Shot[];
  maps: DepthMap[];
  middle: Place;
  /** The others, in the order of filming, with their cameras in the room. */
  others: Shot[][];
}

/** Pixels along a side of the pictures that are compared, per part of the picture that the object fills. Finer ones cost far more and are no surer. */
const FINE = 18;
const COARSE = 10;
const MOST_PIXELS = 64;
/** Cubes along a side of the space, for every pixel. */
const CUBES = 1.25;
/** Degrees between the pictures of a position that are compared. */
const UNLIKE_VIEWS = 8;
/** Turns on the table that are tried, and the most ways that are looked at closely. */
const TURNS = 24;
const FINALISTS = 4;
/** Radians between ways up that are taken for the same. */
const NEARLY = 0.35;
/** Other turns that a position is checked against in full. */
const RIVALS = 3;
/** Times that all are laid and lined up again, unless they go together before. */
const ROUNDS = 2;
/** And again, when some that were left out have found another place. */
const AGAIN = 2;

/** Degrees between ways that count as different. */
const RIVAL = 25;
/** Share of the known outlines that a cube may lie outside of. */
const WRONG_OUTLINES = 0.08;
/** What a part of the object counts that disappears, and one that nobody else has seen. Colours that are nothing alike count 1. */
const GONE = 3;
const UNSHARED = 0.35;
/** Colours, as shares of red, green and blue, that count as the same, and how much more is nothing alike. */
const ALIKE = 0.12;
const UNLIKE = 0.2;
/** Keeps the shares of dark colours from being noise. */
const DARK = 0.02;
/** Once all are together: how far the outlines of a position may be from all others, in reaches. For a real cube it was .007 to .018 at the right way, and mostly .03 and more when it was 12 degrees off. */
const APART = 0.025;
/** How much better each has to fit than turned otherwise, by finer colours. Wrong ways of a real cube, half a turn off, were behind by .16 and more, and right ones mostly ahead by .10 and more. */
const CLOSELY_AHEAD = 0.05;
/** That of the one in the middle. When two halves of a real cube lay half a turn apart, each vouched for its own, and it was .13 at most, but mostly .21 to .35 when all was right, and .17 twice. */
const MOSTLY_AHEAD = 0.15;
/** And how much more of the outlines has to be gone when the one in the middle is turned by 45 degrees. Bottles had .006 at most, a cube .023 and more. A single position of a cube may have .005 all the same. */
const TELLS = 0.012;
/** More than this share of the positions has to go together. When a third and more contradicts the rest, it is not known which of them are right: four of seven went together with .40, and one of the four was 92 degrees off. */
const TOGETHER = 2 / 3;
/** One that is laid again may show this much of the surface that no other has filmed, as a share of all. Anything fits where nothing is known: sides of made-up boxes went 90 degrees wrong that way, showing .18 to .24, and then vouched for others. Right ones of a real cube showed .02 at most. */
const UNFILMED = 0.12;

/** A small picture. */
interface Look {
  size: number;
  camera: Shot['camera'];
  on: Uint8Array;
  /** On it, right beside it, or where the picture has ended. */
  near: Uint8Array;
  /** Shares of red and green, and how bright. */
  tint: Float32Array;
}

/** What is held against a position. There is doubt when it is more than 0. */
interface Held {
  i: number;
  doubt: number;
  told: string;
  /** How far a further position is ahead of its rivals. */
  lead?: number;
  /** How much its outlines say about how it is turned. */
  outline?: number;
}

interface Told {
  /** The smaller the better. */
  misfit: number;
  /** Share of the outlines where nothing of the object is left. */
  gone: number;
}

/**
 * How the object lies in each of the others, as motions from the known position to the room: null for those
 * that are in doubt, and nothing at all when a third or more are, or fewer than three are left. Something
 * round tells nothing by its outline, and something that was held in the hand did not turn on the table.
 */
export function turnedByHand({ known, maps, middle, others }: ByHand): { ways: (Motion | null)[] | null; lead: number; told: string } {
  const leads: string[] = [];
  const filled = shareOf(known.map((shot) => viewOf(shot, shot.size)));
  const [fine, coarse] = [FINE, COARSE].map((across) => Math.min(MOST_PIXELS, Math.round(across / filled)));
  const positions = [known, ...others].map((shots) => {
    const views = unlike(shots, middle).map((shot) => viewOf(shot, shot.size));
    return { shots, looks: { [fine]: views.map((view) => lookOf(view, fine)), [coarse]: views.map((view) => lookOf(view, coarse)) } };
  });
  // The known one is one of them, in the order of filming.
  const order = positions.map((_, i) => i).sort((a, b) => positions[a].shots[0].picture - positions[b].shots[0].picture);
  const ways: (Motion | null)[] = positions.map((_, i) => (i ? null : STILL));
  /** Whether a position lies on another side than all before it. The others turn on the table and do not tilt. */
  const isTipped = positions.map(() => false);
  const moved = (i: number, way: Motion, pixels: number) => positions[i].looks[pixels].map((look) => seenAs(look, way));
  /** How well a position goes with all others of `of`, at both sizes. The space is only cut out when it is asked for. */
  const askedOf = (i: number, of = positions.map((_, j) => j)) => {
    const at = (pixels: number) => {
      let judge: ReturnType<typeof spaceIn> | undefined;
      return (way: Motion): Told => {
        judge ??= spaceIn(of.flatMap((j) => (j === i || !ways[j] ? [] : moved(j, ways[j]!, pixels))), middle, Math.round(pixels * CUBES));
        return judge(moved(i, way, pixels));
      };
    };
    return { finely: at(fine), roughly: at(coarse) };
  };
  const misfitBy = (told: (way: Motion) => Told) => (way: Motion) => told(way).misfit;

  /** Where a position fits best among those of `by`, and how far ahead of every other way. */
  const over = (by: number[]) => {
    const laid = by.flatMap((i) => withWay(positions[i].shots, ways[i]!));
    const seen = laid.map((shot) => viewOf(shot, shot.size));
    const skin = { ...skinOf(laid, seen, by.includes(0) ? maps : seen.map(withoutDepth), middle, SKIN_DETAIL), middle };
    const less = gist(skin);
    const fits = mostlyFilmed(skin.paint) ? waysOver(less) : null;
    // Every way up in which it has lain so far.
    const rests = by.reduce<Motion[]>((out, i) => (out.every((other) => tilt(other, ways[i]!, middle.up) > NEARLY) ? [...out, ways[i]!] : out), []);
    const ask = (i: number) => {
      const { shots, looks } = positions[i];
      const { finely, roughly } = askedOf(i, by);
      const [misfit, rough] = [misfitBy(finely), misfitBy(roughly)];
      const shot = shots[shots.length >> 1];
      const standing = rests.flatMap((rest) => spins(rest, middle, looks[coarse][0], TURNS)).map((way) => ({ ...settle(way, rough, middle, [0.08], false), free: false }));
      const free = fits ? fits(viewOf(shot, STRAY_PIXELS)).flatMap(({ pose }) => {
        const way = chain(undo(shot.camera), pose);
        // Nothing lies nearly like before. Those that do are among the ones that stand.
        return rests.some((rest) => tilt(rest, way, middle.up) < NEARLY) ? [] : [{ ...settle(way, rough, middle, [0.08], true), free: true }];
      }) : [];
      const best = distinct([...standing, ...free], 20, FINALISTS).map(({ way, free }) => ({ ...settle(way, misfit, middle, [0.06, 0.03, 0.015], free), free }));
      const [first, second] = distinct(best, RIVAL, 2);
      return { ...first, lead: (second?.misfit ?? Infinity) - first.misfit };
    };
    /** Puts it there, as exactly as the outlines tell. */
    const lay = (i: number, { way, free }: Way & { free: boolean }) => {
      ways[i] = way;
      isTipped[i] = free;
      const { motions } = lineUpOutlines([laid, withWay(positions[i].shots, way)], middle, [true, isUpright(way, middle.up)]);
      const lined = chain(way, motions[1]);
      if (outlinesApart(laid, withWay(positions[i].shots, lined), middle).apart! < APART) ways[i] = lined;
    };
    const isKnown = (i: number) => {
      const { shots } = positions[i];
      return newlyShown(less, chain(shots[shots.length >> 1].camera, ways[i]!)) < UNFILMED;
    };
    return { ask, lay, isKnown };
  };

  /** What was found for positions that are not laid yet, and how many were laid by then. */
  const answers = new Map<number, Way & { free: boolean; lead: number; by: number }>();
  while (ways.includes(null)) {
    const laid = ways.flatMap((way, i) => (way ? [i] : []));
    const { ask, lay } = over(laid);
    const by = laid.length;
    const next = order.flatMap((i, at) => (!ways[i] && [order[at - 1], order[at + 1]].some((j) => j !== undefined && ways[j]) ? [i] : []));
    // The surest is laid. Older answers hold until one of them is the surest: then it is asked again.
    let i: number;
    do {
      for (const j of next) if (!answers.has(j)) answers.set(j, { ...ask(j), by });
      i = next.reduce((a, b) => (answers.get(b)!.lead > answers.get(a)!.lead ? b : a));
      if (answers.get(i)!.by < by) answers.set(i, { ...ask(i), by });
      else break;
    } while (true);
    const answer = answers.get(i)!;
    lay(i, answer);
    leads.push(`${positions[i].shots[0].picture} by ${answer.lead.toFixed(2)}`);
  }

  /** What the outlines say against a position between the others of `kept`, and how much they would if it were turned. */
  const outlinesOf = (i: number, kept: number[]): Held => {
    const { finely } = askedOf(i, kept);
    const outline = [-Math.PI / 4, Math.PI / 4].reduce((sum, by) => sum + finely(nudged(ways[i]!, middle, 0, by)).gone / 2, -finely(ways[i]!).gone);
    const apart = outlinesApart(kept.flatMap((j) => (j === i ? [] : withWay(positions[j].shots, ways[j]!))), withWay(positions[i].shots, ways[i]!), middle).apart ?? Infinity;
    return { i, outline, doubt: apart / APART - 1, told: `apart ${apart.toFixed(3)}, outline ${outline.toFixed(3)}` };
  };
  /** Where a position fits best close to a way, by finer colours, over what the others of `kept` show. */
  const closerOver = (i: number, kept: number[]) => {
    const shots = spread(positions[i].shots.length, 2).map((k) => positions[i].shots[k]);
    const by = kept.filter((j) => j !== i);
    const rest = by.flatMap((j) => withWay(positions[j].shots, ways[j]!));
    const seen = rest.map((shot) => viewOf(shot, shot.size));
    // The depths are those of the known one, which would only be compared with itself.
    const closer = closeBy(gist({ ...skinOf(rest, seen, by.includes(0) ? maps : seen.map(withoutDepth), middle, SKIN_DETAIL), middle }));
    const [views, back] = [shots.map((shot) => viewOf(shot, STRAY_PIXELS)), undo(shots[0].camera)];
    const steps = shots.map(({ camera }) => chain(camera, back));
    return (way: Motion): Way | null => {
      const found = closer(views, steps, chain(shots[0].camera, way));
      return found && { way: chain(back, found.pose), misfit: found.misfit };
    };
  };
  /** Whether it could be turned otherwise and fit about as well. Small pictures find the rivals, and finer colours decide: in the small ones a white side in warm light looked just like the yellow one. */
  const rivalsOf = (i: number, kept: number[]): Held => {
    const { finely, roughly } = askedOf(i, kept);
    // Some of them only find their way back to where it lies.
    const others = (turned: Way[], from = ways[i]!) => turned.filter(({ way }) => degreesApart(way.R, from.R) > RIVAL);
    const turned = others(spins(ways[i]!, middle, positions[i].looks[coarse][0], TURNS).map((way) => settle(way, misfitBy(roughly), middle, [0.08], false)));
    const rivals = others(distinct(turned, RIVAL, RIVALS).map(({ way }) => settle(way, misfitBy(finely), middle, [0.06, 0.03], false)));
    const best = (ways: Way[]) => Math.min(...ways.map(({ misfit }) => misfit));
    const closer = closerOver(i, kept);
    const here = closer(ways[i]!);
    // The one that all were laid over is not counted among the others. A wrong one is what they all have in common.
    const lead = here ? best(others(rivals.flatMap(({ way }) => closer(way) ?? []), here.way)) - here.misfit : -Infinity;
    return { i, lead: i ? lead : undefined, doubt: 1 - lead / CLOSELY_AHEAD, told: `closely ahead ${lead.toFixed(2)}, off by ${(here?.misfit ?? Infinity).toFixed(2)}` };
  };
  const nameOf = (i: number) => positions[i].shots[0].picture;

  /** Moves all of them together, so that the known one lies as it did. */
  const asKnown = () => {
    const back = undo(ways[0]!);
    ways.forEach((way, i) => { ways[i] = chain(way!, back); });
  };
  /** Lays those that are not in `kept` over the rest, wherever that is sure. While little was known, they may have been laid as a side that only looks alike. */
  const layAgain = (kept: number[]): number[] => {
    const found: number[] = [];
    for (let isNew = true; isNew; ) {
      const by = [...kept, ...found];
      const { ask, lay, isKnown } = over(by);
      const asked = positions.flatMap((_, i) => (by.includes(i) ? [] : [{ i, answer: ask(i) }])).sort((a, b) => b.answer.lead - a.answer.lead);
      const next = asked.find(({ i, answer }) => {
        lay(i, answer);
        return isKnown(i) && [outlinesOf, rivalsOf].every((test) => test(i, [...by, i]).doubt <= 0);
      });
      if (next) found.push(next.i);
      if (next?.i === 0) asKnown();
      isNew = !!next && asked.length > 1;
    }
    return found;
  };

  // The first ones were laid while little was known. Now each has all the others. Colours alone leave them some ten
  // degrees off, and outlines alone stay in whatever way is close by, so they take turns.
  let told = '';
  let those = positions.map((_, i) => i);
  let again = 0;
  for (let round = 0; round < ROUNDS + again; round++) {
    for (const i of those) {
      const { finely, roughly } = askedOf(i, those);
      const starts = [0, -0.45, -0.22, 0.22, 0.45].map((by) => settle(nudged(ways[i]!, middle, 0, by), misfitBy(roughly), middle, [0.08], isTipped[i]));
      ways[i] = settle(starts.reduce((a, b) => (b.misfit < a.misfit ? b : a)).way, misfitBy(finely), middle, [0.08, 0.04, 0.02], isTipped[i]).way;
    }
    // Outlines alone say little about how far a side was tipped over, and its colours a lot.
    for (const i of those) if (isTipped[i]) ways[i] = closerOver(i, those)(ways[i]!)?.way ?? ways[i];
    if (those.includes(0)) asKnown();
    const { motions } = lineUpOutlines(those.map((i) => withWay(positions[i].shots, ways[i]!)), middle, those.map((i) => isUpright(ways[i]!, middle.up)));
    those.forEach((i, k) => { ways[i] = chain(ways[i]!, motions[k]); });

    // Whatever contradicts the others or could lie in another way too is left out, one after the other: a side that is missing is better than a wrong one.
    let kept = those;
    const lines: string[] = [];
    let lead = -Infinity;
    // What takes the least time is asked first. When most contradict each other, the first ones were laid wrongly. One that could lie in two ways says nothing against the rest.
    let tests = [outlinesOf, rivalsOf];
    while (tests.length && kept.length > 2 && (tests.length < 2 || kept.length * 2 > positions.length)) {
      const checks = kept.map((i) => tests[0](i, kept));
      const worst = checks.reduce((a, b) => (b.doubt > a.doubt ? b : a));
      lines.push(checks.map(({ i, told }) => `${nameOf(i)} ${told}`).join('; '));
      if (worst.doubt > 0) kept = kept.filter((i) => i !== worst.i);
      else if (percentile(checks.map(({ outline }) => outline ?? Infinity), 0.5) < TELLS) break;
      else {
        tests = tests.slice(1);
        lead = percentile(checks.flatMap(({ lead }) => lead ?? []), 0.5);
      }
    }
    told = lines.slice(-2).join('; ');
    if (tests.length) continue;
    const found = kept.length < positions.length && again < AGAIN ? layAgain(kept) : [];
    if (found.length) {
      those = [...kept, ...found].sort((a, b) => a - b);
      again++;
      continue;
    }
    if (lead < MOSTLY_AHEAD) continue;
    // The others were laid over this one, and nothing else has depths.
    if (!kept.includes(0) || kept.length <= positions.length * TOGETHER) break;
    const out = positions.flatMap((_, i) => (kept.includes(i) ? [] : [nameOf(i)]));
    return { lead, ways: ways.slice(1).map((way, i) => (kept.includes(i + 1) ? way : null)), told: `laid ${leads.join(', ')}. Together after ${round + 1}${out.length ? `, without ${out.join(', ')}` : ''}: ${told}` };
  }
  return { ways: null, lead: -Infinity, told: `laid ${leads.join(', ')}. Together: ${told}` };
}

/** Pictures of a position that were taken from different directions, the first and the last among them. From one spot they all show the same. */
function unlike(shots: Shot[], { centre }: Place): Shot[] {
  const ways = shots.map(({ camera }) => normalize(subtract(positionOf(camera), centre)));
  const across = Math.acos(Math.min(1, ...ways.flatMap((a, i) => ways.slice(i + 1).map((b) => dot(a, b))))) * (180 / Math.PI);
  return spread(shots.length, 1 + Math.ceil(across / UNLIKE_VIEWS)).map((i) => shots[i]);
}

/** Cubes along a side for the rough skin, and pixels of a picture laid over it. */
const SKIN_DETAIL = 56;
const STRAY_PIXELS = 128;

/** A smaller copy that everything here can work with, and that costs little to hand to a worker. */
export function smallShot(shot: Shot, pixels: number): Shot {
  const size = Math.min(pixels, shot.size);
  const { rgb, outline, camera } = viewOf(shot, size);
  const rgba = new Uint8ClampedArray(size * size * 4);
  for (let q = 0; q < size * size; q++) {
    for (let k = 0; k < 3; k++) rgba[q * 4 + k] = rgb[q * 3 + k];
    rgba[q * 4 + 3] = outline[q];
  }
  const by = size / shot.size;
  const smaller = ({ left, top, right, bottom }: Shot['box']) => ({ left: left * by, top: top * by, right: right * by, bottom: bottom * by });
  return { ...shot, size, camera, rgba, box: smaller(shot.box), edge: smaller(shot.edge) };
}

/** Whether it stands on the table like in the known position, only turned. */
export const isUpright = (way: Motion, up: Vec3): boolean => tilt(way, STILL, up) < 0.01;

/** Its pictures with cameras as if the object lay as in the known position. */
export const withWay = (shots: Shot[], way: Motion): Shot[] => shots.map((shot) => ({ ...shot, camera: { ...shot.camera, ...chain(shot.camera, way) } }));
const seenAs = (look: Look, way: Motion): Look => ({ ...look, camera: { ...look.camera, ...chain(look.camera, way) } });

/** How much of the width of a picture the object usually fills. */
const shareOf = (views: View[]) => percentile(views.map(({ outline, size }) => Math.sqrt(outline.reduce((sum, v) => sum + (v > 129 ? 1 : 0), 0)) / size), 0.5);

function lookOf({ size: from, rgb, outline, camera }: View, size: number): Look {
  const step = from / size;
  const [on, near] = [new Uint8Array(size * size), new Uint8Array(size * size)];
  const tint = new Float32Array(size * size * 3);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const sum = [0, 0, 0, 0];
      let n = 0;
      for (let j = Math.floor(y * step); j < (y + 1) * step && j < from; j++) {
        for (let i = Math.floor(x * step); i < (x + 1) * step && i < from; i++, n++) {
          const q = j * from + i;
          for (let k = 0; k < 3; k++) sum[k] += rgb[q * 3 + k];
          sum[3] += outline[q];
        }
      }
      const [r, g, b, shown] = sum.map((v) => v / n / 255);
      const q = y * size + x;
      // Half shown is where the picture has ended: there may be more of the object.
      on[q] = shown > 0.506 ? 1 : 0;
      if (shown > 0.494) near[q] = 1;
      const bright = r + g + b + 3 * DARK;
      tint.set([(r + DARK) / bright, (g + DARK) / bright, Math.log(bright)], q * 3);
    }
  }
  for (let q = 0; q < on.length; q++) {
    if (!on[q]) continue;
    const x = q % size;
    if (x) near[q - 1] = 1;
    if (x + 1 < size) near[q + 1] = 1;
    if (q >= size) near[q - size] = 1;
    if (q + size < on.length) near[q + size] = 1;
  }
  return { size, camera: { ...camera, f: camera.f / step, cx: camera.cx / step, cy: camera.cy / step }, on, near, tint };
}

/** Where each cube shows in a picture, and which one is in front at every pixel. */
interface Shown {
  look: Look;
  pixel: Int32Array;
  depth: Float32Array;
  front: Float32Array;
  who: Int32Array;
}

/** The cubes behind every pixel, the nearest first: those of pixel q are from `from[q]` up to `from[q + 1]`. A cube covers four pixels, or gaps would show between them. */
function behind({ look: { size }, pixel, depth }: Shown): { from: Int32Array; cubes: Int32Array } {
  const nearest = Int32Array.from(depth, (_, i) => i).sort((a, b) => depth[a] - depth[b]);
  const from = new Int32Array(size * size + 1);
  const spots = [0, 1, size, size + 1];
  for (const p of pixel) if (p >= 0) for (const by of spots) from[p + by + 1]++;
  for (let q = 0; q < size * size; q++) from[q + 1] += from[q];
  const next = from.slice();
  const cubes = new Int32Array(from[size * size]);
  for (const i of nearest) if (pixel[i] >= 0) for (const by of spots) cubes[next[pixel[i] + by]++] = i;
  return { from, cubes };
}

/** The space that the known pictures leave for the object, and how well further pictures go with it. */
function spaceIn(known: Look[], { centre, reach, up, floor }: Place, side: number): (looks: Look[]) => Told {
  const cell = (2 * reach) / side;
  const mayMiss = Math.floor(known.length * WRONG_OUTLINES);
  const at: number[] = [];
  for (let c = 0; c < side; c++) {
    for (let b = 0; b < side; b++) {
      for (let a = 0; a < side; a++) {
        const p = [a, b, c].map((v, k) => centre[k] - reach + (v + 0.5) * cell) as Vec3;
        if (floor !== null && dot(up, p) < floor) continue;
        let missed = 0;
        for (let j = 0; j < known.length && missed <= mayMiss; j++) {
          const { camera: { R, t, f, cx, cy }, size, near } = known[j];
          const d = R[6] * p[0] + R[7] * p[1] + R[8] * p[2] + t[2];
          const u = Math.floor((f * (R[0] * p[0] + R[1] * p[1] + R[2] * p[2] + t[0])) / d + cx);
          const v = Math.floor((f * (R[3] * p[0] + R[4] * p[1] + R[5] * p[2] + t[1])) / d + cy);
          if (u < 0 || v < 0 || u >= size || v >= size || !near[v * size + u]) missed++;
        }
        if (missed <= mayMiss) at.push(...p);
      }
    }
  }
  const count = at.length / 3;
  /** With `left`, cubes beside the outline are taken out of it. */
  const show = (look: Look, left?: Uint8Array): Shown => {
    const [pixel, depth] = [new Int32Array(count), new Float32Array(count)];
    const { size, near, camera: { R, t, f, cx, cy } } = look;
    for (let i = 0; i < count; i++) {
      const [x, y, z] = [at[i * 3], at[i * 3 + 1], at[i * 3 + 2]];
      const d = R[6] * x + R[7] * y + R[8] * z + t[2];
      const u = (f * (R[0] * x + R[1] * y + R[2] * z + t[0])) / d + cx;
      const v = (f * (R[3] * x + R[4] * y + R[5] * z + t[1])) / d + cy;
      const [a, b] = [Math.floor(u), Math.floor(v)];
      if (left && (a < 0 || b < 0 || a >= size || b >= size || !near[b * size + a])) left[i] = 0;
      const [p, q] = [Math.floor(u - 0.5), Math.floor(v - 0.5)];
      pixel[i] = p < 0 || q < 0 || p + 1 >= size || q + 1 >= size ? -1 : q * size + p;
      depth[i] = d;
    }
    return { look, pixel, depth, front: new Float32Array(size * size), who: new Int32Array(size * size) };
  };
  const before = known.map((look) => {
    const shown = show(look);
    return { ...shown, ...behind(shown) };
  });
  const allBefore = known.reduce((sum, { on }) => sum + on.reduce((all, v) => all + v, 0), 0);
  /** Share of the known outlines where nothing is left. Cubes are only ever taken away, so the first that is left behind a pixel is the one that shows. */
  const goneBefore = (left: Uint8Array): number => {
    let gone = 0;
    for (const { look: { on }, depth, front, from, cubes } of before) {
      for (let q = 0; q < on.length; q++) {
        if (!on[q]) continue;
        let n = from[q];
        while (n < from[q + 1] && !left[cubes[n]]) n++;
        front[q] = n < from[q + 1] ? depth[cubes[n]] : Infinity;
        if (n === from[q + 1]) gone++;
      }
    }
    return gone / allBefore;
  };
  /** The same for further pictures, and what shows in them. */
  const goneNow = (list: Shown[], left: Uint8Array): number => {
    let [gone, all] = [0, 0];
    for (const { look: { size, on }, pixel, depth, front, who } of list) {
      front.fill(Infinity);
      who.fill(-1);
      for (let i = 0; i < count; i++) {
        const first = pixel[i];
        if (!left[i] || first < 0) continue;
        const d = depth[i];
        // Four pixels, or gaps would show between the cubes.
        for (let k = 0; k < 4; k++) {
          const q = first + (k & 1) + (k > 1 ? size : 0);
          if (d >= front[q]) continue;
          front[q] = d;
          who[q] = i;
        }
      }
      for (let q = 0; q < on.length; q++) {
        if (!on[q]) continue;
        all++;
        if (who[q] < 0) gone++;
      }
    }
    return gone / all;
  };
  return (looks) => {
    const left = new Uint8Array(count).fill(1);
    const now = looks.map((look) => show(look, left));
    const gone = goneNow(now, left) + goneBefore(left);
    let [wrong, shared, all] = [0, 0, 0];
    for (const { look, who } of now) {
      const { size, on, tint } = look;
      const [spots, seen]: number[][] = [[], []];
      for (let q = 0; q < on.length; q++) {
        if (!on[q]) continue;
        all++;
        const i = who[q];
        if (i < 0) continue;
        let [r, g, l, n] = [0, 0, 0, 0];
        for (let j = 0; j < before.length; j++) {
          const { look: other, pixel, depth, front } = before[j];
          const p = pixel[i];
          if (p < 0 || !other.on[p] || depth[i] > front[p] + 1.8 * cell) continue;
          r += other.tint[p * 3];
          g += other.tint[p * 3 + 1];
          l += other.tint[p * 3 + 2];
          n++;
        }
        if (!n) continue;
        spots.push(q);
        seen.push(r / n, g / n, l / n);
      }
      shared += spots.length;
      // The light may have changed for all of it.
      const light = percentile(spots.map((q, i) => seen[i * 3 + 2] - tint[q * 3 + 2]), 0.5) || 0;
      for (let i = 0; i < spots.length; i++) {
        let least = 1;
        for (let k = 0; k < 9; k++) {
          const q = spots[i] + (k % 3) - 1 + (Math.floor(k / 3) - 1) * size;
          if (!on[q]) continue;
          const r = seen[i * 3] - tint[q * 3];
          const g = seen[i * 3 + 1] - tint[q * 3 + 1];
          const l = seen[i * 3 + 2] - tint[q * 3 + 2] - light;
          least = Math.min(least, Math.max(0, Math.abs(r) + Math.abs(g) + Math.abs(r + g) - ALIKE) / UNLIKE + 0.25 * Math.min(1, Math.abs(l)));
        }
        wrong += least;
      }
    }
    return { misfit: GONE * gone + (wrong + UNSHARED * (all - shared)) / all, gone };
  };
}

interface Way {
  way: Motion;
  misfit: number;
}

/** The best of them that differ by more than so many degrees. */
function distinct<W extends Way>(ways: W[], degrees: number, most: number): W[] {
  const out: W[] = [];
  for (const one of [...ways].sort((a, b) => a.misfit - b.misfit)) if (out.length < most && out.every(({ way }) => degreesApart(way.R, one.way.R) > degrees)) out.push(one);
  return out;
}

/** Radians between the ways up of two resting positions. */
const tilt = (a: Motion, b: Motion, up: Vec3) => Math.acos(Math.min(1, dot(turn(transpose(a.R), up), turn(transpose(b.R), up))));

/** Turned about its own middle by `by` radians, or slid by as many reaches, along up and the two level ways. */
function nudged(way: Motion, { centre, reach, up }: Place, k: number, by: number): Motion {
  const axis = [up, ...levelAxes(up)][k % 3];
  if (k >= 3) return { R: way.R, t: add(way.t, scale(axis, by * reach)) };
  const R = multiply(turnAround(axis, by), way.R);
  return { R, t: subtract(move(way, centre), turn(R, centre)) };
}

/** Goes to the best way close by. Unless `freely`, it stays on the table. */
function settle(way: Motion, told: (way: Motion) => number, middle: Place, steps: number[], freely: boolean): Way {
  let misfit = told(way);
  for (const step of steps) {
    for (let round = 0, better = true; better && round < 4; round++) {
      better = false;
      for (const k of freely ? [0, 1, 2, 3, 4, 5] : [0, 4, 5]) {
        for (const by of [step, -step]) {
          const next = nudged(way, middle, k, by);
          const now = told(next);
          if (now >= misfit) continue;
          [way, misfit, better] = [next, now, true];
          break;
        }
      }
    }
  }
  return { way, misfit };
}

/** Turned on the table in every way, and moved there to where this picture shows it. */
function spins(rest: Motion, { centre, up }: Place, { size, on, camera }: Look, count: number): Motion[] {
  let [left, top, right, bottom] = [size, size, 0, 0];
  on.forEach((v, q) => {
    if (!v) return;
    const [x, y] = [q % size, Math.floor(q / size)];
    [left, right, top, bottom] = [Math.min(left, x), Math.max(right, x + 1), Math.min(top, y), Math.max(bottom, y + 1)];
  });
  const eye = positionOf(camera);
  const ray = turn(transpose(camera.R), [((left + right) / 2 - camera.cx) / camera.f, ((top + bottom) / 2 - camera.cy) / camera.f, 1]);
  const now = add(eye, scale(ray, dot(up, subtract(move(rest, centre), eye)) / dot(up, ray)));
  return Array.from({ length: count }, (_, i) => {
    const R = multiply(turnAround(up, (2 * Math.PI * i) / count), rest.R);
    return { R, t: subtract(now, turn(R, centre)) };
  });
}

/** For a picture that says where the object ends, but not how far away it is. */
export const withoutDepth = (view: View): DepthMap => ({ view, depth: new Float32Array(view.size ** 2), clear: new Float32Array(view.size ** 2), agree: new Uint8Array(view.size ** 2) });
