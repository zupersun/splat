// Whoever turns the object to show its underside often leaves it like that for
// only a moment. One or two pictures make no shape of their own. But by then
// the object is known from its other pictures, so each of them can be laid over
// it: every way to turn the object is tried, and its outline and colours decide.
// Sides that nobody has filmed yet may have any colour.

import { spread, type Middle } from './fit';
import type { Paint } from '../paint/paint';
import type { View } from '../shot';
import type { Points } from '../surface/surface';
import { add, chain, degreesApart, dot, multiply, scale, subtract, turn, turnAround, undo, type Mat3, type Motion, type Vec3 } from '../vec';

/** What is known of the object so far. */
export interface Known {
  points: Points;
  paint: Paint;
  middle: Pick<Middle, 'centre' | 'reach'>;
}

export interface Laid {
  /** From places on the object to the camera of the picture. */
  pose: Motion;
  /** How badly it fits: outline and colours, from 0. */
  misfit: number;
  /** How much worse the next best, clearly different way fits. */
  lead: number;
}

/** Ways to turn the object that are tried first. No turn is then further than about 12 degrees from one of them. */
const TURNS = 3000;
/** Points of the surface, and pixels a side, for every stage. */
const ROUGH = { points: 700, size: 32 };
const MIDDLING = { points: 1500, size: 48 };
const FINE = { points: 5000, size: 96 };
/** Ways that go on to the next stage. */
const PROMISING = 30;
const FINALISTS = 5;
/** Ways closer together than this many degrees are the same one, and end up in the same place. */
const SAME = 10;
const RIVAL = 25;
/** What a pixel costs on one side of the outline only, compared with one of a wrong colour. */
const OUTLINE = 3;
/** What a side of unknown colour costs. At half of this, real pictures of a cube with its white side up seemed to show the side that nobody had filmed. */
const UNKNOWN = 0.6;
/** Logarithms of colour this far apart are different colours. Brightness changes with the light, so it says little. */
const OTHER_TINT = 0.6;
const OTHER_LIGHT = 1.2;
const LIGHT_WORTH = 0.3;
/** The camera changes a whole picture by this much at most. */
const MOST_LIGHT = 1;
const MOST_TINT = 0.25;
/** Added before taking logarithms, so that noise in the dark does not count. */
const DARK = 0.06;
/** Outline values in between are neither on the object nor beside it. */
const BESIDE = 90;
const ON = 166;

/** Points of the object around its middle, in reaches, so that all numbers below are about 1. */
interface Model {
  count: number;
  at: Float32Array;
  facing: Float32Array;
  /** Logarithms, red, green and blue. */
  tint: Float32Array;
  filmed: Uint8Array;
}

/** A picture made small. */
interface Small {
  size: number;
  f: number;
  cx: number;
  cy: number;
  /** 1 on the object, 0 beside it, 2 where nobody knows. */
  on: Uint8Array;
  tint: Float32Array;
  box: { left: number; top: number; right: number; bottom: number };
}

interface Way {
  pose: Motion;
  misfit: number;
}

/** Compares pictures with the object. */
interface Over {
  /** The ways in which a picture fits, the best first. None when it does not fit at all. */
  ways(view: View, near?: Motion): Way[];
  /** Pictures between which only the phone moved, by `steps` from the first. Only the object is moved, never one of them against another. */
  asOne(views: View[], steps: Motion[], near: Motion): { poses: Motion[]; each: number[]; misfit: number };
}

function over({ points, paint, middle }: Known): Over {
  const models = [ROUGH, MIDDLING, FINE].map(({ points: count }) => thinOut(points, paint, middle, count));
  const ready = new Map<View, { pictures: Small[]; scorers: ReturnType<typeof scorer>[] }>();
  const readied = (view: View) => {
    const pictures = [ROUGH, MIDDLING, FINE].map(({ size }) => shrink(view, size));
    const made = { pictures, scorers: models.map((model, i) => scorer(model, pictures[i])) };
    ready.set(view, made);
    return made;
  };
  const ways = (view: View, near?: Motion) => {
    const { pictures, scorers } = ready.get(view) ?? readied(view);
    const placed = (near ? [inReaches(near, middle).R] : EVEN_TURNS).flatMap((R) => {
      const pose = placedBy(models[0], pictures[0], R);
      return pose ? [{ pose, misfit: scorers[0](pose) }] : [];
    });
    const rough = distinct(placed, SAME, PROMISING).map(({ pose }) => refine(scorers[1], pose, 0.14, 0.03));
    const fine = distinct(rough, SAME, FINALISTS).map(({ pose }) => refine(scorers[2], pose, 0.03, 0.002));
    return fine.map(({ pose, misfit }) => ({ pose: fromReaches(pose, middle), misfit })).sort((a, b) => a.misfit - b.misfit);
  };
  const asOne: Over['asOne'] = (views, steps, near) => {
    const scores = views.map((view) => (ready.get(view) ?? readied(view)).scorers[2]);
    const all = (first: Motion) => steps.map(({ R, t }) => chain({ R, t: scale(t, 1 / middle.reach) }, first));
    const eachOf = (first: Motion) => all(first).map((pose, i) => Math.min(MOST, scores[i](pose)));
    const { pose, misfit } = refine((first) => eachOf(first).reduce((sum, one) => sum + one, 0) / views.length, inReaches(near, middle), 0.03, 0.004);
    return { poses: all(pose).map((one) => fromReaches(one, middle)), each: eachOf(pose), misfit };
  };
  return { ways, asOne };
}
/** What a picture counts at most that does not fit at all. */
const MOST = 1.5;

/** The best of them, and how far it is ahead. */
function surest(ways: Way[]): Laid | null {
  const [best, second] = distinct(ways, RIVAL, 2);
  return best ? { pose: best.pose, misfit: best.misfit, lead: second ? second.misfit - best.misfit : Infinity } : null;
}

/** All the ways in which a picture fits, the best first. */
export const waysOver = (known: Known): ((view: View) => Way[]) => over(known).ways;

/** Where pictures between which only the phone moved fit best, all as one, close to where the first of them is said to be. */
export function closeBy(known: Known): (views: View[], steps: Motion[], near: Motion) => Way | null {
  const { ways, asOne } = over(known);
  return (views, steps, near) => {
    const [first] = ways(views[0], near);
    if (!first) return null;
    const { poses, misfit } = asOne(views, steps, first.pose);
    return { pose: poses[0], misfit };
  };
}

/** Lays pictures over the object. Null when nothing fits at all. */
export function layer(known: Known): (view: View, near?: Motion) => Laid | null {
  const { ways } = over(known);
  return (view, near) => surest(ways(view, near));
}

/** A picture that belongs to no resting position. */
export interface Stray {
  /** Its number in the scan. */
  picture: number;
  view: View;
  /** Where the room says the camera was, if it does. */
  room?: Motion;
  /** Pictures with another number show the object turned. Undefined when nobody knows. */
  lay?: number;
  /** How it was laid when less was known of the object. Then it is only seen whether that still holds. */
  laid?: Laid | null;
}

/** How badly a picture may fit, and how much better than in any other way. In computer-made scans and a real one, the right ones had at most 0.57 and at least 0.07. Three with 0.57 to 0.70, and 0.06 to 0.08, were 32 to 147 degrees off. */
const FITS = 0.6;
const SURELY = 0.065;
export const isSure = ({ misfit, lead }: Pick<Laid, 'misfit' | 'lead'>): boolean => misfit < FITS && lead > SURELY;
/** Where it was laid before, it may fit this much worse once more is known. A side of unknown colour costs UNKNOWN, one of the wrong colour up to 1. */
const WORSE_NOW = 0.02;
/** With a start from another picture, it may fit this much worse than that one. */
const WORSE = 0.12;

/** Pictures of a moment that say how the object lay, and ways that they are asked about. Only the first and the last propose any: they differ the most. */
const JUDGES = 4;
const PROPOSED = 12;

/**
 * Lays all pictures of a moment over the object as one. A single picture may fit
 * better in a wrong way, by a shadow or by a side that nobody has filmed, and
 * then looks sure of it. All of them seldom make the same mistake. They have to
 * share one way exactly: if each may shift the object a little, wrong ways fit
 * too well. Null if the object was turned in between, or if the room does not
 * say where the phone was.
 */
function layAsOne({ ways, asOne }: Over, strays: Stray[]): (Laid | null)[] | null {
  const rooms = strays.flatMap(({ room }) => room ?? []);
  if (strays.length < 2 || rooms.length < strays.length) return null;
  const judges = spread(strays.length, JUDGES);
  const [views, first] = [judges.map((i) => strays[i].view), undo(rooms[judges[0]])];
  const steps = judges.map((i) => chain(rooms[i], first));
  const ends = [0, judges.length - 1].map((j) => ({ j, own: ways(views[j]) }));
  const proposed = ends.flatMap(({ j, own }) => own.map(({ pose, misfit }) => ({ pose: chain(undo(steps[j]), pose), misfit })));
  const judged = distinct(proposed, SAME, PROPOSED).map(({ pose }) => {
    const { poses, each, misfit } = asOne(views, steps, pose);
    return { pose: poses[0], poses, each, misfit };
  });
  const best = surest(judged);
  if (!best) return strays.map(() => null);
  const { poses, each } = judged.find(({ pose }) => pose === best.pose)!;
  // It was turned if the first and the last picture are both sure, of clearly different ways.
  const [from, to] = ends.map(({ j, own }) => {
    const alone = surest(own);
    return alone && isSure(alone) ? chain(undo(steps[j]), alone.pose).R : null;
  });
  if (from && to && degreesApart(from, to) > RIVAL && ends.some(({ j, own }) => each[j] > own[0].misfit + WORSE)) return null;
  const sure = best.misfit < FIT_AS_ONE && best.lead > SURELY_AS_ONE;
  return strays.map((_, i) => {
    const j = judges.indexOf(i);
    return sure && each[j] < FIT_AS_ONE ? { pose: poses[j], misfit: each[j], lead: best.lead } : null;
  });
}
/** When several agree, each may fit a little worse. In 188 moments with known answers, 130 were then right and 2 wrong. Each picture by itself: 124 and 19. */
const FIT_AS_ONE = 0.7;
const SURELY_AS_ONE = 0.075;

/**
 * Lays each of them over the object. Null for those that fit nowhere, or in more
 * than one way. The object mostly lay still from one picture to the next, so
 * they are first asked together, and one that is sure tells where to look for
 * its neighbours.
 */
export function layAll(known: Known, strays: Stray[]): (Laid | null)[] {
  const compared = over(known);
  const lay = (view: View, near?: Motion) => surest(compared.ways(view, near));
  let found: (Laid | null)[] = strays.map(() => null);
  // One that was turned in the middle fits nowhere as a whole.
  const parts = partsOf(strays);
  const partWith = (i: number) => parts.find((part) => part.includes(strays[i]));
  const near = (i: number, from: number): Laid | null => {
    // Where it lay before a turn says nothing about how it lies after it.
    if (partWith(i) !== partWith(from)) return null;
    const [here, there, sure] = [strays[i]?.room, strays[from]?.room, found[from]];
    if (!here || !there || !sure) return null;
    const laid = lay(strays[i].view, chain(chain(here, undo(there)), sure.pose));
    return laid && laid.misfit < Math.min(FITS, sure.misfit + WORSE) ? { ...laid, lead: sure.lead } : null;
  };
  if (strays.some(({ laid }) => laid)) {
    return strays.map(({ view, laid }) => {
      const now = laid && lay(view, laid.pose);
      return now && now.misfit < laid.misfit + WORSE_NOW ? { ...now, lead: laid.lead } : null;
    });
  }
  let asOne = layAsOne(compared, strays);
  if (parts.length > 1 && !asOne?.some(Boolean)) {
    const each = parts.map((part) => layAsOne(compared, part) ?? part.map(() => null));
    if (each.flat().some(Boolean)) asOne = each.flat();
  }
  if (asOne) found = asOne;
  strays.forEach(({ view }, i) => {
    found[i] ??= near(i, i - 1);
    if (found[i] || asOne) return;
    const laid = lay(view);
    if (laid && isSure(laid)) found[i] = laid;
  });
  for (let i = strays.length - 2; i >= 0; i--) found[i] ??= near(i, i + 1);
  return found;
}

/** The best ways, each clearly different from those before it. */
function distinct<W extends { pose: Motion; misfit: number }>(ways: W[], degrees: number, most: number): W[] {
  const out: W[] = [];
  for (const way of ways.sort((a, b) => a.misfit - b.misfit)) {
    if (out.length === most) break;
    if (out.every((other) => degreesApart(other.pose.R, way.pose.R) > degrees)) out.push(way);
  }
  return out;
}

const inReaches = ({ R, t }: Motion, { centre, reach }: Known['middle']): Motion => ({ R, t: scale(add(turn(R, centre), t), 1 / reach) });
const fromReaches = ({ R, t }: Motion, { centre, reach }: Known['middle']): Motion => ({ R, t: subtract(scale(t, reach), turn(R, centre)) });

function thinOut({ count, at, facing }: Points, { colour, filmed }: Paint, { centre, reach }: Known['middle'], most: number): Model {
  const every = Math.max(1, count / most);
  const n = Math.floor(count / every);
  const out: Model = { count: n, at: new Float32Array(n * 3), facing: new Float32Array(n * 3), tint: new Float32Array(n * 3), filmed: new Uint8Array(n) };
  for (let j = 0; j < n; j++) {
    const i = Math.floor(j * every);
    for (let k = 0; k < 3; k++) {
      out.at[j * 3 + k] = (at[i * 3 + k] - centre[k]) / reach;
      out.facing[j * 3 + k] = facing[i * 3 + k];
      out.tint[j * 3 + k] = Math.log(colour[i * 3 + k] + DARK);
    }
    out.filmed[j] = filmed[i];
  }
  return out;
}

function shrink({ size: from, rgb, outline, camera }: View, size: number): Small {
  const step = from / size;
  const on = new Uint8Array(size * size);
  const tint = new Float32Array(size * size * 3);
  const box = { left: size, top: size, right: 0, bottom: 0 };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [sum, q] = [[0, 0, 0, 0], y * size + x];
      let n = 0;
      for (let b = Math.floor(y * step); b < Math.max(Math.floor((y + 1) * step), Math.floor(y * step) + 1); b++) {
        for (let a = Math.floor(x * step); a < Math.max(Math.floor((x + 1) * step), Math.floor(x * step) + 1); a++, n++) {
          const i = b * from + a;
          for (let k = 0; k < 3; k++) sum[k] += rgb[i * 3 + k];
          sum[3] += outline[i];
        }
      }
      const value = sum[3] / n;
      on[q] = value > ON ? 1 : value < BESIDE ? 0 : 2;
      for (let k = 0; k < 3; k++) tint[q * 3 + k] = Math.log(sum[k] / n / 255 + DARK);
      if (value < 128) continue;
      box.left = Math.min(box.left, x);
      box.right = Math.max(box.right, x + 1);
      box.top = Math.min(box.top, y);
      box.bottom = Math.max(box.bottom, y + 1);
    }
  }
  return { size, f: camera.f / step, cx: camera.cx / step, cy: camera.cy / step, on, tint, box };
}

/** Turned like this, the object is as far away, and as far to the side, as makes it as large as the outline. */
function placedBy({ count, at }: Model, { f, cx, cy, box }: Small, R: Mat3): Motion | null {
  const wide = Math.hypot(box.right - box.left, box.bottom - box.top);
  if (!(wide > 0)) return null;
  const middle = [((box.left + box.right) / 2 - cx) / f, ((box.top + box.bottom) / 2 - cy) / f];
  let t: Vec3 = [middle[0] * ((2 * f) / wide), middle[1] * ((2 * f) / wide), (2 * f) / wide];
  for (let round = 0; round < 3; round++) {
    let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
    for (let i = 0; i < count; i += 3) {
      const x = at[i * 3];
      const y = at[i * 3 + 1];
      const z = at[i * 3 + 2];
      const d = R[6] * x + R[7] * y + R[8] * z + t[2];
      if (d < 0.1) return null;
      const u = (R[0] * x + R[1] * y + R[2] * z + t[0]) / d;
      const v = (R[3] * x + R[4] * y + R[5] * z + t[1]) / d;
      if (u < left) left = u;
      if (u > right) right = u;
      if (v < top) top = v;
      if (v > bottom) bottom = v;
    }
    const depth = (t[2] * Math.hypot(right - left, bottom - top) * f) / wide;
    t = [t[0] + (middle[0] - (left + right) / 2) * t[2], t[1] + (middle[1] - (top + bottom) / 2) * t[2], t[2]];
    t = scale(t, depth / t[2]);
  }
  return { R, t };
}

/** Draws the points as they look from a pose, and compares that with the picture. */
function scorer({ count, at, facing, tint, filmed }: Model, picture: Small): (pose: Motion) => number {
  const { size, f, cx, cy, on } = picture;
  const front = new Float32Array(size * size);
  const drawn = new Int32Array(size * size);
  const light = new Float64Array(3);
  /** The surface of something of this size, spread over its points, tells how large each has to be drawn. */
  const spread = Math.sqrt(9 / count);
  return ({ R, t }) => {
    front.fill(Infinity);
    drawn.fill(-1);
    const wide = Math.max(1, Math.min(5, Math.ceil((spread * f) / t[2])));
    // Every point is drawn as a square, which sticks out by half of it.
    const inwards = ((wide / 2) * t[2]) / f;
    for (let i = 0; i < count; i++) {
      const nx = facing[i * 3];
      const ny = facing[i * 3 + 1];
      const nz = facing[i * 3 + 2];
      const x = at[i * 3] - nx * inwards;
      const y = at[i * 3 + 1] - ny * inwards;
      const z = at[i * 3 + 2] - nz * inwards;
      const px = R[0] * x + R[1] * y + R[2] * z + t[0];
      const py = R[3] * x + R[4] * y + R[5] * z + t[1];
      const d = R[6] * x + R[7] * y + R[8] * z + t[2];
      if (d < 0.1) return Infinity;
      const towards = px * (R[0] * nx + R[1] * ny + R[2] * nz) + py * (R[3] * nx + R[4] * ny + R[5] * nz) + d * (R[6] * nx + R[7] * ny + R[8] * nz);
      if (towards > 0) continue;
      const u = Math.round((f * px) / d + cx - wide / 2);
      const v = Math.round((f * py) / d + cy - wide / 2);
      for (let b = Math.max(0, v); b < Math.min(size, v + wide); b++) {
        for (let a = Math.max(0, u); a < Math.min(size, u + wide); a++) {
          const q = b * size + a;
          if (d >= front[q]) continue;
          front[q] = d;
          drawn[q] = i;
        }
      }
    }
    lightOf(picture, tint, filmed, drawn, light);
    let both = 0;
    let one = 0;
    let wrong = 0;
    for (let q = 0; q < on.length; q++) {
      const i = drawn[q];
      if (on[q] === 2) continue;
      if (on[q] === 1 && i >= 0) {
        both++;
        wrong += filmed[i] ? unlike(tint, i, picture.tint, q, light) : UNKNOWN;
      } else if (on[q] === 1 || i >= 0) one++;
    }
    return both ? (OUTLINE * one) / (both + one) + wrong / both : Infinity;
  };
}

/**
 * How much lighter or darker, and warmer or colder, a picture is than the
 * object's own colours: the camera sets both anew all the time. Colours that are
 * clearly other ones do not count.
 */
function lightOf({ on, tint: seen }: Small, tint: Float32Array, filmed: Uint8Array, drawn: Int32Array, light: Float64Array): void {
  light.fill(0);
  for (let round = 0; round < 2; round++) {
    let red = 0;
    let green = 0;
    let blue = 0;
    let n = 0;
    for (let q = 0; q < on.length; q++) {
      const i = drawn[q];
      if (on[q] !== 1 || i < 0 || !filmed[i] || unlike(tint, i, seen, q, light) > 0.8) continue;
      red += tint[i * 3] - seen[q * 3];
      green += tint[i * 3 + 1] - seen[q * 3 + 1];
      blue += tint[i * 3 + 2] - seen[q * 3 + 2];
      n++;
    }
    if (!n) return;
    const all = Math.max(-MOST_LIGHT, Math.min(MOST_LIGHT, (red + green + blue) / 3 / n));
    [red, green, blue].forEach((sum, k) => { light[k] = all + Math.max(-MOST_TINT, Math.min(MOST_TINT, sum / n - all)); });
  }
}

/** From 0 for the same colour to 1 for another one. */
function unlike(a: Float32Array, i: number, b: Float32Array, q: number, add: Float64Array): number {
  const red = a[i * 3] - b[q * 3] - add[0];
  const green = a[i * 3 + 1] - b[q * 3 + 1] - add[1];
  const blue = a[i * 3 + 2] - b[q * 3 + 2] - add[2];
  const light = (red + green + blue) / 3;
  const tint = Math.sqrt((red - light) ** 2 + (green - light) ** 2 + (blue - light) ** 2);
  return Math.min(1, tint / OTHER_TINT + (LIGHT_WORTH * Math.abs(light)) / OTHER_LIGHT);
}

/** Moves the object in smaller and smaller steps for as long as it fits better. Steps are in radians and reaches. */
export function refine(score: (pose: Motion) => number, pose: Motion, from: number, to: number): { pose: Motion; misfit: number } {
  let misfit = score(pose);
  for (let step = from; step >= to; step /= 2) {
    // Once no way has helped since the last move, all that follow were tried from here already.
    for (let n = 0, inVain = 0; n < 6 * ROUNDS && inVain < 6; n++) {
      inVain++;
      for (const by of [step, -step]) {
        const next = stepped(pose, n % 6, by);
        const now = score(next);
        if (now >= misfit) continue;
        [pose, misfit, inVain] = [next, now, 0];
        break;
      }
    }
  }
  return { pose, misfit };
}
/** So often each way is tried at most, with steps of the same size. */
const ROUNDS = 6;

/** Turned around its own middle, or moved. */
function stepped({ R, t }: Motion, way: number, by: number): Motion {
  const axis: Vec3 = [+(way % 3 === 0), +(way % 3 === 1), +(way % 3 === 2)];
  return way < 3 ? { R: multiply(turnAround(axis, by), R), t } : { R, t: add(t, scale(axis, way === 5 ? by * t[2] : by)) };
}

/** Turns spread evenly over all there are: the "super Fibonacci" spiral of Alexa, 2022. */
export function evenTurns(count: number): Mat3[] {
  const [phi, psi] = [Math.SQRT2, 1.533751168755204288118041];
  return Array.from({ length: count }, (_, i) => {
    const s = i + 0.5;
    const [r, q] = [Math.sqrt(s / count), Math.sqrt(1 - s / count)];
    const [a, b] = [(2 * Math.PI * s) / phi, (2 * Math.PI * s) / psi];
    const [x, y, z, w] = [r * Math.sin(a), r * Math.cos(a), q * Math.sin(b), q * Math.cos(b)];
    return [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)];
  });
}

const EVEN_TURNS = evenTurns(TURNS);

/** Fewer points tell as much, and are sooner given to a worker. */
export function gist({ points, paint, middle }: Known): Known {
  const every = Math.max(1, points.count / FINE.points);
  const kept = Int32Array.from({ length: Math.floor(points.count / every) }, (_, j) => Math.floor(j * every));
  const pick = (from: Float32Array) => Float32Array.from({ length: kept.length * 3 }, (_, j) => from[kept[Math.floor(j / 3)] * 3 + (j % 3)]);
  return { points: { count: kept.length, at: pick(points.at), facing: pick(points.facing) }, paint: { colour: pick(paint.colour), filmed: paint.filmed.length ? Uint8Array.from(kept, (i) => paint.filmed[i]) : paint.filmed }, middle };
}

/** Those that came right after one another, which are of use to each other. */
export function moments<S extends { picture: number }>(strays: S[]): S[][] {
  const out: S[][] = [];
  for (const stray of strays) {
    const last = out.at(-1);
    if (last && stray.picture - last.at(-1)!.picture <= 1) last.push(stray);
    else out.push([stray]);
  }
  return out;
}

/**
 * Share of the surface that has to be filmed before parts of a moment are laid. What nobody has filmed may have any
 * colour, so with much of that a wrong way fits as well, and seems just as sure. In 49 cases from computer-made scans,
 * 105 parts were then right and 4 wrong; with less than this, 21 and 48. How far around the cameras went is no
 * measure: it was 87 and 98 degrees for real cubes that were filmed all round, but from above.
 */
const MOSTLY = 0.65;

/** Whether most of the object was filmed. */
export function mostlyFilmed({ filmed }: Pick<Paint, 'filmed'>): boolean {
  let count = 0;
  for (const one of filmed) if (one) count++;
  return count > 0 && count >= filmed.length * MOSTLY;
}

/** Parts of a moment between which the object was seen to move. A picture that nobody knows this of goes with those before it. */
export function partsOf<S extends { lay?: number }>(moment: S[]): S[][] {
  const out: S[][] = [];
  let lay: number | undefined;
  for (const stray of moment) {
    if (!out.length || (lay !== undefined && stray.lay !== undefined && lay !== stray.lay)) out.push([stray]);
    else out.at(-1)!.push(stray);
    lay = stray.lay ?? lay;
  }
  return out;
}

/** How much of the surface this pose shows that nobody has filmed yet, as a share of all of it. */
export function newlyShown({ points, paint }: Known, pose: Motion): number {
  const eye = undo(pose).t;
  let fresh = 0;
  for (let i = 0; i < points.count; i++) {
    if (paint.filmed[i]) continue;
    const way = subtract(eye, [points.at[i * 3], points.at[i * 3 + 1], points.at[i * 3 + 2]]);
    const facing: Vec3 = [points.facing[i * 3], points.facing[i * 3 + 1], points.facing[i * 3 + 2]];
    if (dot(way, facing) > SQUARE_ON * Math.hypot(...way)) fresh++;
  }
  return points.count ? fresh / points.count : 0;
}
/** Seen more slanted than this cosine, a side is hardly shown. */
const SQUARE_ON = 0.35;
