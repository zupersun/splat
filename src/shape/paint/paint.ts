// Colours the surface from the pictures. The same spot is lit differently in
// each picture, more so once the object was turned under the lamp, so all
// pictures are first brought to one shared lighting. And the surface is measured
// a little wrong, so they do not quite agree where things are, and mixing them
// would blur the print. So each is first bent a little to agree with the others.

import { broadly, type Average, type Broadly } from './bands';
import { fromAbove, missingAt, NONE, tintAt, type FromAbove } from './fromAbove';
import { USUAL_UP, withoutGround } from './ground';
import { distanceToOutline } from '../grid';
import { findRims, type Look, type Rims } from './rims';
import type { View } from '../shot';
import { sharpened } from './sharpen';
import type { Points } from '../surface/surface';
import { cross, positionOf, transpose, turn, type Vec3 } from '../vec';

/** Red, green and blue from 0 to 1 for every point, and whether any picture shows it. */
export interface Paint {
  colour: Float32Array;
  filmed: Uint8Array;
  /** From 0 to 1, how far from the outline the pictures show a point at best. Low values may have some of the background in their colour. Without it, all are sure. */
  sure?: Float32Array;
}

/** How the pictures were taken. */
export interface Filmed {
  /** Up as each picture's camera saw it. With this, the colour of the ground is taken out of the light, and the lamp if the object was turned over. */
  ups?: (Vec3 | undefined)[];
  /** A level direction, seen likewise. */
  acrosses?: (Vec3 | undefined)[];
  /** Pictures whose cameras may be a little off, so that they would smear the print that others show. */
  loose?: Set<number>;
  /** The round that each picture belongs to. The object lay in another way in each. */
  rounds?: number[];
  /** What shows on it is the room. */
  isMirror?: boolean;
}

/** What was found out about the pictures while painting, for more of the same. */
export interface Painted extends Paint {
  /** Paints other points of the same surface, from sharper copies of the same pictures. `viewAt` makes them one at a time, because together they would take too much memory. */
  more(points: Points, viewAt: (picture: number) => View): Paint;
  /** How shiny the object is, from 0 to 1. */
  gloss(): number;
}

/** What to add to one picture's logarithms: by which way the surface faces, by how far it faces up in the room, and by place in the picture. */
interface Light {
  sides: Float32Array;
  above: FromAbove;
  up: Vec3;
  /** Two level directions in the room. */
  across?: Vec3;
  beside?: Vec3;
  places: Float32Array;
}

/** What one picture shows of some points. */
interface Sighting {
  view: View;
  point: Int32Array;
  /** Where in the picture, as shares of its size. */
  x: Float32Array;
  y: Float32Array;
  /** Cosine between the surface and the line to the camera: 1 is square on. */
  square: Float32Array;
  /** The logarithm of the colour there. */
  log: Float32Array;
}

/** Surfaces seen more slanted than this are too smeared to use. */
const SLANTED = 0.2;
const TOO_SLANTED_TO_PAINT = 0.25;
/** Pixels this close to the outline may show what is behind the object. */
const EDGE = 3;
/** Outline values from here on are surely on the object. */
const ON = 200;
/** The shared lighting is worked out on a grid this fine across the picture. */
const LIGHT_GRID = 28;
const LIGHT_ROUNDS = 6;
/** One in so many points is enough for that. All points of all pictures at once took 400 MB for a long scan. */
const LIGHT_SAMPLE = 7;
/** Differences in brightness and in tint that are more likely a mismatch than light. */
const ODD_LIGHT = 0.6;
const ODD_TINT = 0.15;
/** Light from the six main directions, each red, green and blue. */
const SIDES = 6;
/** Added before taking logarithms, so that black stays finite. */
const DARK = 0.03;
const BLUR = [1, 6, 15, 20, 15, 6, 1];
/** Rounds in which the pictures are lined up with each other, and how far each may move them, in pixels. */
const NUDGES = [3, 3, 2, 1];
/** One in so many points is enough for that. */
const NUDGE_SAMPLE = 5;
/** Keeps pictures where they are when there is nothing to see. */
const NUDGE_HOLD = 0.02;
/** Shine is looked for in one of so many points, seen at least this square on, in no more pictures than this. */
const GLINT_SAMPLE = 5;
const SQUARE_ENOUGH = 0.35;
const MOST_GLINTS = 64;
/** With fewer pictures of a point, or fewer points in a place, nothing can be told. */
const FEWEST_GLINTS = 5;
const FEWEST_POINTS = 8;
/** Glints are averaged over places this many steps wide, and this much brighter than usual is as shiny as it gets. */
const AROUND = 15;
const GLARING = 0.06;
/** How crisp a picture is shows in one of so many points, seen at least this square on, in no more pictures than this. */
const CRISP_SAMPLE = 7;
const SQUARE_ON = 0.5;
const MOST_SEEN = 64;
/** With fewer pictures of a point nothing can be told, and with less difference in brightness across two pixels there is no print. */
const FEWEST_SEEN = 4;
const PRINT = 12;
/** A picture with less print than this, all differences added up, is taken to be as crisp as the others. */
const LITTLE_PRINT = 500;
/** The least and the most that crispness may count for. */
const BLURRED = 0.2;
const CRISP = 1.5;
/** Once shadows are taken out, colours from here on come ever closer to the brightest there is, without reaching it. Cut off there, the lines between bright tiles vanished. */
const BRIGHT = 0.8;
/**
 * Outlines are a pixel or two off and pictures are soft, so near an outline there is some of the background in the colours.
 * On real objects they were off by 0.11 at 5 pixels of 480 from it, by 0.05 at 7 and by 0.015 at 9. So a picture counts for
 * less and less from this share of its size on, down to the last number at EDGE. That also lets one picture fade out where
 * the next takes over, instead of ending in a ragged line. The distance is looked up in an outline of this many pixels.
 */
const DEEP = 9 / 480;
const RIM = 3 / 480;
const HARDLY = 0.05;
const COARSE = 160;
/** On a mirror, how many times as much a picture of the first round counts. The others then only decide where that one saw next to nothing. */
const AS_SHOWN = 20;
/** And only pictures worth at least this share of the best decide there. Otherwise three of the wrong round outvote two of the right one. */
const ONE_ROUND = 0.3;
/** Pictures that decide a point's colour. */
const VOTERS = 6;
/** What a loose picture counts for among them, so that the others decide wherever they show a point at all well. With 0.1 it still smeared the print of a jar near the side that only loose ones show. */
const LOOSE = 0.01;

// The functions below go through millions of points. They make and take apart no
// lists (`const [a, b] = …`) in there, because in Safari that took longer than
// the calculation.

/**
 * `step` is the distance between neighbouring points. `fine` is for the finished object: it keeps small print sharp and edges free of bands, which takes longer.
 */
export function paint(points: Points, views: View[], step: number, fine = false, { ups, acrosses, loose = new Set(), rounds, isMirror = false }: Filmed = {}): Painted {
  const look = looker(points, step);
  // Only the numbers of the points a picture shows are kept. Where they are in it is quickly worked out again.
  const shown = views.map(look);
  // The rough shapes go without, because what joining takes for a match was measured like that.
  const insides = views.map((view) => (fine ? insideOf(view) : null));
  const worth = crispness(points, views, shown).map((crisp, s) => crisp ** 2 * (loose.has(s) ? LOOSE : 1));
  const rims = fine ? findRims(points, step) : null;
  if (rims) views.forEach((view, s) => showRims(rims, points, view, shown[s], worth[s]));
  const lit = rims?.facings(points) ?? points.facing;
  const sampled = views.map((view, s) => sample(points, view, shown[s]));
  const lights = isMirror && rounds ? lightOfRounds(lit, sampled, rounds, loose) : shareLight(lit, sampled, ups, loose, acrosses);
  const counts = isMirror && rounds ? countsOf(rounds) : null;
  const changes = fine && !isMirror && rounds ? changesOf(points, lit, sampled, lights, insides, rounds, loose, step) : null;
  const shifts = views.map(() => new Float32Array(LIGHT_GRID * LIGHT_GRID * 3));
  const mix = mixer(points, counts ? ONE_ROUND : 0);
  /** What brings every picture's round to the others, on some points. Pictures of one round follow each other. */
  const changeOn = (some: Points) => {
    let round: number | undefined;
    let change: Float32Array | null = null;
    return (s: number) => {
      if (changes && rounds![s] !== round) change = changes.get((round = rounds![s]))!(some);
      return change;
    };
  };
  const showing = function* (lists: Int32Array[], change: (s: number) => Float32Array | null = () => null): Iterable<Showing> {
    for (let s = 0; s < views.length; s++) yield { view: views[s], shown: lists[s], light: lights[s], change: change(s), shifts: shifts[s], worth: worth[s], lit, inside: insides[s], counts: counts ? counts[s] : 1 };
  };
  const some = shown.map((all) => all.filter((i) => i % NUDGE_SAMPLE === 0));
  for (const reach of fine ? NUDGES : []) {
    const { colour } = mix(showing(some), NUDGE_SAMPLE);
    views.forEach((view, s) => nudge(points, view, some[s], lights[s], shifts[s], lit, colour, reach));
  }
  return {
    ...painted(mix(showing(shown, changeOn(points)), 1)),
    gloss: () => glossOf(points, views, shown, lights, shifts, lit, step),
    more(others, viewAt) {
      const look = looker(others, step, points);
      const facings = rims?.facings(others) ?? others.facing;
      const change = changeOn(others);
      const sharp = function* (): Iterable<Showing> {
        for (let s = 0; s < views.length; s++) {
          const view = sharpened(viewAt(s));
          const larger = view.size / views[s].size;
          yield { view, shown: look(view), light: lights[s], change: change(s), shifts: shifts[s].map((v) => v * larger), worth: worth[s] / larger, lit: facings, inside: insides[s], counts: counts ? counts[s] : 1 };
        }
      };
      return painted(mixer(others, counts ? ONE_ROUND : 0)(sharp(), 1));
    },
  };
}

const painted = ({ colour, weight, sure }: Required<Pick<Paint, 'colour' | 'sure'>> & { weight: Float32Array }): Paint => ({ colour, filmed: Uint8Array.from(weight, (w) => (w > 0 ? 1 : 0)), sure });

/** For every round, what brings its broad colours to those of all together. Null when there is only one. */
function changesOf(points: Points, facing: Float32Array, sightings: Sighting[], lights: Light[], insides: (Float32Array | null)[], rounds: number[], loose: Set<number>, step: number): Map<number, Broadly> | null {
  const list = [...new Set(rounds)];
  if (list.length < 2) return null;
  const { count } = points;
  const none = (): Average => ({ log: new Float32Array(count * 3), weight: new Float32Array(count) });
  const all = none();
  const each = list.map((round) => {
    const { log, weight } = none();
    sightings.forEach((sighting, s) => rounds[s] === round && addToAverage(sighting, lights[s], facing, log, weight, loose.has(s) ? LOOSE : 1, insides[s]));
    for (let i = 0; i < count; i++) {
      if (!weight[i]) continue;
      all.weight[i] += weight[i];
      for (let k = i * 3; k < i * 3 + 3; k++) {
        all.log[k] += log[k];
        log[k] /= weight[i];
      }
    }
    return { log, weight };
  });
  for (let i = 0; i < count; i++) if (all.weight[i]) for (let k = i * 3; k < i * 3 + 3; k++) all.log[k] /= all.weight[i];
  return new Map(each.map((some, n) => [list[n], broadly(points, some, all, step)]));
}

/** For a mirror. What it shows of the table and the ceiling is all there is to see on it, so that is no light to be taken out, and pictures of two rounds have no light in common. */
function lightOfRounds(facing: Float32Array, sightings: Sighting[], rounds: number[], loose: Set<number>): Light[] {
  const lights: Light[] = [];
  for (const round of new Set(rounds)) {
    const own = sightings.flatMap((_, s) => (rounds[s] === round ? [s] : []));
    const shared = shareLight(facing, own.map((s) => sightings[s]), undefined, new Set(own.flatMap((s, n) => (loose.has(s) ? [n] : []))));
    own.forEach((s, n) => (lights[s] = shared[n]));
  }
  return lights;
}

/**
 * What each picture counts for on a mirror. In every round it shows another room, and two at once look like fog. The first round is
 * the one in which the object lay as it is shown, so its lower half mirrors the table. Where a place faced up decides nothing: with
 * the ceiling in both halves, a case looks striped.
 */
const countsOf = (rounds: number[]): number[] | null => (new Set(rounds).size > 1 ? rounds.map((round) => (round ? 1 : AS_SHOWN)) : null);

/** How far inside the outline a picture is, on a coarse grid of COARSE by COARSE, as shares of its size. */
function insideOf({ outline, size }: View): Float32Array {
  const coarse = new Uint8Array(COARSE * COARSE);
  for (let y = 0; y < COARSE; y++) for (let x = 0; x < COARSE; x++) coarse[y * COARSE + x] = outline[Math.floor(((y + 0.5) * size) / COARSE) * size + Math.floor(((x + 0.5) * size) / COARSE)];
  return distanceToOutline({ outline: coarse, size: COARSE }).map((v) => -v / COARSE);
}

/** From HARDLY near the outline to 1 well inside. `x` and `y` run from 0 to 1 across the picture. */
function faded(inside: Float32Array | null, x: number, y: number): number {
  if (!inside) return 1;
  const u = Math.max(0, Math.min(COARSE - 1.001, x * COARSE - 0.5));
  const v = Math.max(0, Math.min(COARSE - 1.001, y * COARSE - 0.5));
  const a = Math.floor(u);
  const b = Math.floor(v);
  const i = b * COARSE + a;
  const deep = (inside[i] * (1 - u + a) + inside[i + 1] * (u - a)) * (1 - v + b) + (inside[i + COARSE] * (1 - u + a) + inside[i + COARSE + 1] * (u - a)) * (v - b);
  return Math.max(HARDLY, Math.min(1, (deep - RIM) / (DEEP - RIM)));
}

/**
 * How crisp each picture is: how steep the print in it is, compared with the middle one of all pictures
 * that show the same points. Moving the phone blurs some, and which ones is not known otherwise. When only
 * nearness counted, blurred pictures from close by smeared what others showed clearly.
 */
function crispness(points: Points, views: View[], shown: Int32Array[]): number[] {
  const n = Math.ceil(points.count / CRISP_SAMPLE);
  const values = new Float32Array(n * MOST_SEEN);
  const counts = new Uint8Array(n);
  const each = views.map((view, s) => steepness(points, view, shown[s], values, counts));
  const usual = new Float32Array(n);
  for (let q = 0; q < n; q++) if (counts[q] >= FEWEST_SEEN) usual[q] = values.subarray(q * MOST_SEEN, q * MOST_SEEN + counts[q]).sort()[counts[q] >> 1];
  return each.map(({ point, steep }) => {
    let [own, others] = [0, 0];
    for (let j = 0; j < point.length; j++) {
      const middle = usual[point[j]];
      if (middle < PRINT) continue;
      // The outline of something behind, or a glint, is no print.
      own += Math.min(steep[j], 4 * middle);
      others += middle;
    }
    return others < LITTLE_PRINT ? 1 : Math.max(BLURRED, Math.min(CRISP, own / others));
  });
}

/** How much the colour changes across two pixels, at the points one picture shows. Also adds that to `values`. */
function steepness(points: Points, view: View, shown: Int32Array, values: Float32Array, counts: Uint8Array): { point: Int32Array; steep: Float32Array } {
  const from: Vec3 = positionOf(view.camera);
  const row = view.size * 3;
  const far = view.size - 4;
  const point = new Int32Array(Math.ceil(points.count / CRISP_SAMPLE));
  const steep = new Float32Array(point.length);
  let n = 0;
  for (let j = 0; j < shown.length; j++) {
    const i = shown[j];
    if (i % CRISP_SAMPLE) continue;
    look(points, view.camera, from, i);
    const u = here.x - 0.5;
    const v = here.y - 0.5;
    if (here.square < SQUARE_ON || u < 3 || v < 3 || u > far || v > far) continue;
    // One pixel to each side is as far into its own pixel, so the place has to be found only once.
    const at = pixelAt(view, u, v);
    let sum = 0;
    for (let k = 0; k < 3; k++) {
      const across = between(view.rgb, at + 3 + k, row) - between(view.rgb, at - 3 + k, row);
      const down = between(view.rgb, at + row + k, row) - between(view.rgb, at - row + k, row);
      sum += across * across + down * down;
    }
    const q = i / CRISP_SAMPLE;
    point[n] = q;
    steep[n] = Math.sqrt(sum);
    if (counts[q] < MOST_SEEN) values[q * MOST_SEEN + counts[q]++] = steep[n];
    n++;
  }
  return { point: point.subarray(0, n), steep: steep.subarray(0, n) };
}

/** One picture, and the points to colour from it. */
interface Showing {
  view: View;
  shown: Int32Array;
  light: Light;
  /** What else to add to the logarithms, by point, see changesOf. */
  change: Float32Array | null;
  shifts: Float32Array;
  /** More for a crisp picture, less for a loose one, and less by as much as its pixels are smaller than those the pictures were first weighed with. */
  worth: number;
  /** Which way the points face for the light, see `rims.ts`. */
  lit: Float32Array;
  /** How far inside the outline it is, see `insideOf`, if that counts. */
  inside: Float32Array | null;
  /** How many times as much it counts as others, see countsOf. */
  counts: number;
}

/** Tells `rims` what a picture shows. */
function showRims(rims: Rims, points: Points, view: View, shown: Int32Array, worth: number): void {
  const from: Vec3 = positionOf(view.camera);
  const seen = new Uint8Array(points.count);
  for (let n = 0; n < shown.length; n++) seen[shown[n]] = 1;
  const read: Look = (i, out, to) => {
    if (!seen[i]) return 0;
    look(points, view.camera, from, i);
    if (here.square < TOO_SLANTED_TO_PAINT) return 0;
    const at = pixelAt(view, here.x - 0.5, here.y - 0.5);
    for (let k = 0; k < 3; k++) out[to + k] = between(view.rgb, at + k, view.size * 3);
    return here.square * worth;
  };
  rims.addPicture(shown, read);
}

/** Gives a colour to one in `every` points, from the pictures that show it. Those worth less than `least` of the best have no say. The result is written over by the next. */
function mixer(points: Points, least: number): (pictures: Iterable<Showing>, every: number) => { colour: Float32Array; weight: Float32Array; sure: Float32Array } {
  const { count } = points;
  // The best few of every point: how good, then the colour. All of them would take hundreds of megabytes.
  const samples = new Float32Array(count * VOTERS * 4);
  const colour = new Float32Array(count * 3);
  const weight = new Float32Array(count);
  const sure = new Float32Array(count);
  const voters: Voters = { worth: new Float64Array(VOTERS), colour: new Float64Array(VOTERS * 3), sorted: new Float64Array(VOTERS) };
  return (pictures, every) => {
    for (const list of [samples, colour, weight, sure]) list.fill(0);
    for (const picture of pictures) addPicture(points, picture, samples, colour, weight, sure);
    for (let i = 0; i < count; i += every) {
      if (!weight[i]) continue;
      // Only ever seen slanted: the average of all has to do.
      if (!settle(samples, i, voters, colour, least)) for (let k = 0; k < 3; k++) colour[i * 3 + k] = Math.max(0, Math.min(1, Math.exp(colour[i * 3 + k] / weight[i]) - DARK));
    }
    return { colour, weight, sure };
  };
}

/** Adds what one picture shows of the points to their averages, and to their best few where it is among them. */
function addPicture(points: Points, { view, shown, light, change, shifts, worth, lit, inside, counts }: Showing, samples: Float32Array, colour: Float32Array, weight: Float32Array, sure: Float32Array): void {
  const from: Vec3 = positionOf(view.camera);
  const knee = light.above === NONE ? 1 - 1e-6 : BRIGHT;
  for (let n = 0; n < shown.length; n++) {
    const i = shown[n];
    look(points, view.camera, from, i);
    const w = say(here.square);
    weight[i] += w;
    const slanted = here.square < TOO_SLANTED_TO_PAINT;
    const at = worst(samples, i);
    // The average only serves points that are never seen better than slanted. So most pictures of a point need no closer look.
    if (!slanted) {
      let good = here.square * here.sharp * worth * counts;
      if (good <= samples[at]) continue;
      const fade = faded(inside, here.x / view.size, here.y / view.size);
      good *= fade;
      if (good <= samples[at]) continue;
      if (fade > sure[i]) sure[i] = fade;
      samples[at] = good;
    }
    placeOnGrid(here.x / view.size, here.y / view.size);
    const seen = pixelAt(view, here.x - 0.5 + onGrid(shifts, 0), here.y - 0.5 + onGrid(shifts, 1));
    placeOnGrid(here.x / view.size, here.y / view.size);
    const known = belowUp(light, lit, i);
    for (let k = 0; k < 3; k++) {
      const gain = onGrid(light.places, k) + known + bySide(light, lit, i, k) + (change ? change[i * 3 + k] : 0);
      const value = between(view.rgb, seen + k, view.size * 3) / 255 + DARK;
      if (slanted) colour[i * 3 + k] += w * (Math.log(value) + gain);
      else samples[at + 1 + k] = Math.max(0, value * Math.exp(gain) - DARK);
    }
    if (slanted) continue;
    // All three get less, or orange turns yellow.
    const most = Math.max(samples[at + 1], samples[at + 2], samples[at + 3]);
    const less = most > knee ? (knee + (1 - knee) * (1 - Math.exp((knee - most) / (1 - knee)))) / most : 1;
    for (let k = 1; k <= 3; k++) samples[at + k] *= less;
  }
}

/**
 * How shiny the object is, from 0 to 1. A shiny spot is much brighter than usual in the few pictures
 * where a lamp shows in it, and hardly ever darker. Whether a lamp shows somewhere is luck, so the spots
 * where it did speak for the whole object.
 */
function glossOf(points: Points, views: View[], shown: Int32Array[], lights: Light[], shifts: Float32Array[], lit: Float32Array, step: number): number {
  const numbers = new Int32Array(points.count).fill(-1);
  let n = 0;
  for (let i = 0; i < points.count; i += GLINT_SAMPLE) numbers[i] = n++;
  const values = new Uint8Array(n * MOST_GLINTS);
  const counts = new Uint8Array(n);
  views.forEach((view, s) => addGlints(points, view, shown[s], lights[s], shifts[s], lit, numbers, values, counts));
  // Neighbours together, so that a picture that is a little off at the edge of some print does not count.
  const places = new Map<string, { sum: number; count: number }>();
  for (let i = 0; i < points.count; i += GLINT_SAMPLE) {
    const q = numbers[i];
    const count = counts[q];
    if (count < FEWEST_GLINTS) continue;
    const sorted = values.subarray(q * MOST_GLINTS, q * MOST_GLINTS + count).sort();
    const at = (share: number) => sorted[Math.floor((count - 1) * share)];
    const more = (at(0.9) - 2 * at(0.5) + at(0.1)) / 255;
    const name = [0, 1, 2].map((k) => Math.floor(points.at[i * 3 + k] / step / AROUND)).join();
    const place = places.get(name);
    if (place) {
      place.sum += more;
      place.count++;
    } else places.set(name, { sum: more, count: 1 });
  }
  const all = [...places.values()].filter(({ count }) => count >= FEWEST_POINTS).map(({ sum, count }) => sum / count).sort((a, b) => a - b);
  if (!all.length) return 0;
  return Math.max(0, Math.min(1, all[Math.floor((all.length - 1) * 0.95)] / GLARING));
}

/** Adds how bright one picture shows the points that have a number. By itself, because Safari is slow to speed up a loop in the middle of a long function that runs once. */
function addGlints(points: Points, view: View, shown: Int32Array, light: Light, shifts: Float32Array, lit: Float32Array, numbers: Int32Array, values: Uint8Array, counts: Uint8Array): void {
  const from: Vec3 = positionOf(view.camera);
  const row = view.size * 3;
  for (let n = 0; n < shown.length; n++) {
    const i = shown[n];
    const q = numbers[i];
    if (q < 0 || counts[q] === MOST_GLINTS) continue;
    look(points, view.camera, from, i);
    if (here.square < SQUARE_ENOUGH) continue;
    placeOnGrid(here.x / view.size, here.y / view.size);
    const seen = pixelAt(view, here.x - 0.5 + onGrid(shifts, 0), here.y - 0.5 + onGrid(shifts, 1));
    // A glint is white, so it shows most in what the colour itself has least of.
    let least = 255;
    const known = belowUp(light, lit, i);
    for (let k = 0; k < 3; k++) least = Math.min(least, between(view.rgb, seen + k, row) * Math.exp(known + bySide(light, lit, i, k)));
    values[q * MOST_GLINTS + counts[q]++] = least;
  }
}

/** Moves what a picture shows, a little and smoothly, to where it agrees best with all of them. `reach` is in pixels. */
function nudge(points: Points, view: View, shown: Int32Array, light: Light, shifts: Float32Array, lit: Float32Array, colour: Float32Array, reach: number): void {
  const from: Vec3 = positionOf(view.camera);
  const cells = LIGHT_GRID * LIGHT_GRID;
  const bends = new Float32Array(cells * 3);
  const pulls = new Float32Array(cells * 3);
  const total = new Float32Array(cells).fill(1);
  const row = view.size * 3;
  const far = view.size - reach - 2;
  for (let n = 0; n < shown.length; n++) {
    const i = shown[n];
    look(points, view.camera, from, i);
    if (here.square < TOO_SLANTED_TO_PAINT) continue;
    placeOnGrid(here.x / view.size, here.y / view.size);
    const u = here.x - 0.5 + onGrid(shifts, 0);
    const v = here.y - 0.5 + onGrid(shifts, 1);
    if (u < reach + 1 || v < reach + 1 || u > far || v > far) continue;
    let gx = 0;
    let gy = 0;
    let off = 0;
    const known = belowUp(light, lit, i);
    for (let k = 0; k < 3; k++) {
      const gain = Math.exp(onGrid(light.places, k) + known + bySide(light, lit, i, k));
      const right = between(view.rgb, pixelAt(view, u + reach, v) + k, row);
      const left = between(view.rgb, pixelAt(view, u - reach, v) + k, row);
      const below = between(view.rgb, pixelAt(view, u, v + reach) + k, row);
      const above = between(view.rgb, pixelAt(view, u, v - reach) + k, row);
      gx += ((right - left) / 510 / reach) * gain;
      gy += ((below - above) / 510 / reach) * gain;
      off += colour[i * 3 + k] - (((right + left + below + above) / 1020 + DARK) * gain - DARK);
    }
    const w = here.square / (1 + (off / 0.3) ** 2);
    const to = Math.min(LIGHT_GRID - 1, Math.floor((here.y / view.size) * LIGHT_GRID)) * LIGHT_GRID + Math.min(LIGHT_GRID - 1, Math.floor((here.x / view.size) * LIGHT_GRID));
    bends[to * 3] += w * gx * gx;
    bends[to * 3 + 1] += w * gx * gy;
    bends[to * 3 + 2] += w * gy * gy;
    pulls[to * 3] += w * gx * off;
    pulls[to * 3 + 1] += w * gy * off;
  }
  const bend = blurred(bends, total);
  const pull = blurred(pulls, total);
  for (let c = 0; c < cells; c++) {
    const a = bend[c * 3] + NUDGE_HOLD;
    const b = bend[c * 3 + 1];
    const d = bend[c * 3 + 2] + NUDGE_HOLD;
    const over = a * d - b * b;
    const dx = (d * pull[c * 3] - b * pull[c * 3 + 1]) / over;
    const dy = (a * pull[c * 3 + 1] - b * pull[c * 3]) / over;
    const much = Math.max(1, Math.hypot(dx, dy) / reach);
    shifts[c * 3] += dx / much;
    shifts[c * 3 + 1] += dy / much;
  }
}

/** What a sighting counts for in an average. */
const say = (square: number) => (square - SLANTED) * Math.sqrt(square - SLANTED) + 1e-6;

/** Where a point is in a picture, in pixels, how square on it is seen, and how many pixels a unit of length takes there. */
const here = { x: 0, y: 0, square: 0, sharp: 0 };

function look({ at, facing }: Points, { R, t, f, cx, cy }: View['camera'], from: Vec3, i: number): void {
  const px = at[i * 3];
  const py = at[i * 3 + 1];
  const pz = at[i * 3 + 2];
  const d = R[6] * px + R[7] * py + R[8] * pz + t[2];
  const dx = from[0] - px;
  const dy = from[1] - py;
  const dz = from[2] - pz;
  const away = Math.sqrt(dx * dx + dy * dy + dz * dz);
  here.x = (f * (R[0] * px + R[1] * py + R[2] * pz + t[0])) / d + cx;
  here.y = (f * (R[3] * px + R[4] * py + R[5] * pz + t[1])) / d + cy;
  here.square = (dx * facing[i * 3] + dy * facing[i * 3 + 1] + dz * facing[i * 3 + 2]) / away;
  here.sharp = f / away;
}

function sample(points: Points, view: View, shown: Int32Array): Sighting {
  const point = shown.filter((i) => i % LIGHT_SAMPLE === 0);
  const n = point.length;
  const out: Sighting = { view, point, x: new Float32Array(n), y: new Float32Array(n), square: new Float32Array(n), log: new Float32Array(n * 3) };
  const from: Vec3 = positionOf(view.camera);
  for (let j = 0; j < n; j++) {
    look(points, view.camera, from, point[j]);
    out.x[j] = here.x / view.size;
    out.y[j] = here.y / view.size;
    out.square[j] = here.square;
    const seen = pixelAt(view, here.x - 0.5, here.y - 0.5);
    for (let k = 0; k < 3; k++) out.log[j * 3 + k] = Math.log(between(view.rgb, seen + k, view.size * 3) / 255 + DARK);
  }
  return out;
}

/** Gives the numbers of the points a picture shows: facing it, with none of `hiding` in front, and away from the outline. */
export function looker(points: Points, step: number, hiding = points): (view: View) => Int32Array {
  const { count } = points;
  // Used again for every picture, because phones are slow to free memory.
  const room = (n: number): Seen => ({ depths: new Float32Array(n), us: new Float32Array(n), vs: new Float32Array(n) });
  const seen = room(count);
  const before = hiding === points ? seen : room(hiding.count);
  const shown = new Int32Array(count);
  return (view) => {
    const { camera, size } = view;
    const nearest = project(hiding, camera, step, before);
    if (before !== seen) project(points, camera, step, seen);
    // The nearest surface in every tile, with tiles large enough to leave no gaps between points.
    const tiles = Math.max(8, Math.min(size, Math.round(size / Math.max(1, (step * camera.f) / nearest / 1.3))));
    const front = inFront(before, step, size, tiles);
    return shown.slice(0, keepShown(points, view, step, seen, tiles, front, shown));
  };
}

/** For every point, its distance from the camera and its place in the picture. */
interface Seen {
  depths: Float32Array;
  us: Float32Array;
  vs: Float32Array;
}

/** Fills `seen` and returns the smallest distance. */
function project({ count, at }: Points, { R, t, f, cx, cy }: View['camera'], step: number, { depths, us, vs }: Seen): number {
  let nearest = Infinity;
  for (let i = 0; i < count; i++) {
    const x = at[i * 3];
    const y = at[i * 3 + 1];
    const z = at[i * 3 + 2];
    const d = R[6] * x + R[7] * y + R[8] * z + t[2];
    depths[i] = d;
    if (d < step) continue; // Level with the camera or behind it.
    us[i] = (f * (R[0] * x + R[1] * y + R[2] * z + t[0])) / d + cx;
    vs[i] = (f * (R[3] * x + R[4] * y + R[5] * z + t[1])) / d + cy;
    if (d < nearest) nearest = d;
  }
  return nearest;
}

/** The nearest depth in every tile and the eight around it. */
function inFront({ depths, us, vs }: Seen, step: number, size: number, tiles: number): Float32Array {
  // With a border, because points just outside count for the tiles inside.
  const wide = tiles + 2;
  const own = new Float32Array(wide * wide).fill(Infinity);
  for (let i = 0; i < depths.length; i++) {
    const depth = depths[i];
    if (depth < step) continue;
    const a = Math.floor((us[i] / size) * tiles) + 1;
    const b = Math.floor((vs[i] / size) * tiles) + 1;
    if (a >= 0 && b >= 0 && a < wide && b < wide && depth < own[b * wide + a]) own[b * wide + a] = depth;
  }
  const rows = new Float32Array(wide * tiles);
  for (let b = 0; b < wide; b++) {
    for (let a = 0; a < tiles; a++) {
      const q = b * wide + a;
      rows[b * tiles + a] = Math.min(own[q], own[q + 1], own[q + 2]);
    }
  }
  const front = new Float32Array(tiles * tiles);
  for (let q = 0; q < front.length; q++) front[q] = Math.min(rows[q], rows[q + tiles], rows[q + 2 * tiles]);
  return front;
}

function keepShown({ count, at, facing }: Points, { camera, size, outline }: View, step: number, { depths, us, vs }: Seen, tiles: number, front: Float32Array, shown: Int32Array): number {
  const from: Vec3 = positionOf(camera);
  let n = 0;
  for (let i = 0; i < count; i++) {
    if (depths[i] < step) continue;
    const dx = from[0] - at[i * 3];
    const dy = from[1] - at[i * 3 + 1];
    const dz = from[2] - at[i * 3 + 2];
    const cosine = (dx * facing[i * 3] + dy * facing[i * 3 + 1] + dz * facing[i * 3 + 2]) / Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (cosine < SLANTED) continue;
    const u = Math.floor(us[i]);
    const v = Math.floor(vs[i]);
    if (u < EDGE || v < EDGE || u >= size - EDGE - 1 || v >= size - EDGE - 1) continue;
    const slack = step * (2 + (3 * Math.sqrt(1 - Math.min(1, cosine * cosine))) / cosine);
    if (depths[i] > front[Math.floor((vs[i] / size) * tiles) * tiles + Math.floor((us[i] / size) * tiles)] + slack) continue;
    const q = v * size + u;
    if (outline[q] < ON || outline[q - EDGE] < ON || outline[q + EDGE] < ON || outline[q - EDGE * size] < ON || outline[q + EDGE * size] < ON) continue;
    shown[n++] = i;
  }
  return n;
}

/**
 * Finds, for every picture, the change in brightness and tint that brings it closest
 * to the average of all. Averaging alone would show a seam wherever one picture's view
 * of the object ends. Light depends most on which way a surface faces, so that comes
 * first. By place alone, two sides that meet at an edge gave each other their light.
 * What is left changes slowly across the picture. What the ground and a lamp above do to
 * the light is known before that, when it is known which way is up.
 */
function shareLight(facing: Float32Array, sightings: Sighting[], ups: (Vec3 | undefined)[] | undefined, loose: Set<number>, acrosses?: (Vec3 | undefined)[]): Light[] {
  const count = facing.length / 3;
  const inRoom = sightings.map(({ view }, s): Vec3 => turn(transpose(view.camera.R), ups?.[s] ?? USUAL_UP));
  const level = sightings.map(({ view }, s) => acrosses?.[s] && turn(transpose(view.camera.R), acrosses[s]));
  const above = ups?.every((up) => up) ? fromAbove(facing, count, sightings.map((sighting, s) => ({ ...sighting, up: inRoom[s], across: level[s] })).filter((_, s) => !loose.has(s))) : NONE;
  const lights: Light[] = sightings.map(({ view }, s) => ({
    sides: ups ? withoutGround(view, ups[s]) : new Float32Array(SIDES * 3),
    above,
    up: inRoom[s],
    across: level[s],
    beside: level[s] && cross(inRoom[s], level[s]),
    places: new Float32Array(LIGHT_GRID * LIGHT_GRID * 3),
  }));
  const average = new Float32Array(count * 3);
  const weight = new Float32Array(count);
  for (let round = 0; round < LIGHT_ROUNDS; round++) {
    average.fill(0);
    weight.fill(0);
    sightings.forEach((sighting, s) => addToAverage(sighting, lights[s], facing, average, weight, loose.has(s) ? LOOSE : 1));
    for (let i = 0; i < count; i++) if (weight[i]) for (let k = 0; k < 3; k++) average[i * 3 + k] /= weight[i];
    sightings.forEach((sighting, s) => {
      lightSides(sighting, lights[s], facing, average);
      lights[s].places = lightPlaces(sighting, lights[s], facing, average);
    });
  }
  return lights;
}

function addToAverage({ point, x, y, square, log }: Sighting, light: Light, facing: Float32Array, average: Float32Array, weight: Float32Array, counts: number, inside: Float32Array | null = null): void {
  for (let j = 0; j < point.length; j++) {
    const i = point[j];
    const w = say(square[j]) * counts * faded(inside, x[j], y[j]);
    weight[i] += w;
    placeOnGrid(x[j], y[j]);
    const known = belowUp(light, facing, i);
    for (let k = 0; k < 3; k++) average[i * 3 + k] += w * (log[j * 3 + k] + onGrid(light.places, k) + known + bySide(light, facing, i, k));
  }
}

/** What a point lacks for not facing up. The same for all three colours, so it is worked out once for them. */
function belowUp({ above, up, across, beside }: Light, facing: Float32Array, i: number): number {
  if (above === NONE) return 0;
  const toward = (way: Vec3) => facing[i * 3] * way[0] + facing[i * 3 + 1] * way[1] + facing[i * 3 + 2] * way[2];
  return missingAt(above, toward(up), across && toward(across), beside && toward(beside));
}

/** The light on a point: from the three sides it faces, by how much it faces each. */
function bySide({ sides, above, up, across, beside }: Light, facing: Float32Array, i: number, k: number): number {
  const x = facing[i * 3];
  const y = facing[i * 3 + 1];
  const z = facing[i * 3 + 2];
  const own = x * x * sides[(x > 0 ? 0 : 3) + k] + y * y * sides[(y > 0 ? 6 : 9) + k] + z * z * sides[(z > 0 ? 12 : 15) + k];
  if (above === NONE) return own;
  const level = across && beside;
  return own + tintAt(above, k, x * up[0] + y * up[1] + z * up[2], level ? x * across[0] + y * across[1] + z * across[2] : 0, level ? x * beside[0] + y * beside[1] + z * beside[2] : 0);
}

/** How far one sighting is from the average, after the light by side, and what that counts for. */
const gap = { r: 0, g: 0, b: 0, w: 0 };

function gapTo(average: Float32Array, { point, square, log }: Sighting, light: Light, facing: Float32Array, j: number): void {
  const i = point[j];
  const known = belowUp(light, facing, i);
  const r = average[i * 3] - log[j * 3] - known - bySide(light, facing, i, 0);
  const g = average[i * 3 + 1] - log[j * 3 + 1] - known - bySide(light, facing, i, 1);
  const b = average[i * 3 + 2] - log[j * 3 + 2] - known - bySide(light, facing, i, 2);
  const bright = (r + g + b) / 3;
  const tint = Math.sqrt((r - bright) * (r - bright) + (g - bright) * (g - bright) + (b - bright) * (b - bright));
  gap.r = r;
  gap.g = g;
  gap.b = b;
  gap.w = say(square[j]) / (1 + (bright / ODD_LIGHT) ** 2 + (tint / ODD_TINT) ** 2);
}

/** Moves the light of every side closer to the average. */
function lightSides(sighting: Sighting, light: Light, facing: Float32Array, average: Float32Array): void {
  const sum = new Float32Array(SIDES * 3);
  // The one keeps a side that is hardly seen as it was.
  const total = new Float32Array(SIDES).fill(1);
  for (let j = 0; j < sighting.point.length; j++) {
    gapTo(average, sighting, light, facing, j);
    for (let a = 0; a < 3; a++) {
      const to = facing[sighting.point[j] * 3 + a];
      const side = a * 2 + (to > 0 ? 0 : 1);
      const w = gap.w * to * to;
      total[side] += w;
      sum[side * 3] += w * gap.r;
      sum[side * 3 + 1] += w * gap.g;
      sum[side * 3 + 2] += w * gap.b;
    }
  }
  for (let q = 0; q < light.sides.length; q++) light.sides[q] += sum[q] / total[Math.floor(q / 3)];
}

/** What is still missing to the average, on the grid. */
function lightPlaces(sighting: Sighting, light: Light, facing: Float32Array, average: Float32Array): Float32Array {
  const { point, x, y } = sighting;
  const sum = new Float32Array(LIGHT_GRID * LIGHT_GRID * 3);
  const total = new Float32Array(LIGHT_GRID * LIGHT_GRID);
  for (let j = 0; j < point.length; j++) {
    gapTo(average, sighting, light, facing, j);
    const cell = Math.floor(y[j] * LIGHT_GRID) * LIGHT_GRID + Math.floor(x[j] * LIGHT_GRID);
    total[cell] += gap.w;
    sum[cell * 3] += gap.w * Math.max(-0.9, Math.min(0.9, gap.r));
    sum[cell * 3 + 1] += gap.w * Math.max(-0.9, Math.min(0.9, gap.g));
    sum[cell * 3 + 2] += gap.w * Math.max(-0.9, Math.min(0.9, gap.b));
  }
  return blurred(sum, total);
}

function blurred(sum: Float32Array, total: Float32Array): Float32Array {
  let [from, weight] = [sum, total];
  for (const stride of [1, LIGHT_GRID]) {
    const to = new Float32Array(sum.length);
    const sums = new Float32Array(total.length);
    for (let i = 0; i < total.length; i++) {
      const place = stride === 1 ? i % LIGHT_GRID : Math.floor(i / LIGHT_GRID);
      for (let q = -3; q <= 3; q++) {
        if (place + q < 0 || place + q >= LIGHT_GRID) continue;
        const j = i + q * stride;
        sums[i] += BLUR[q + 3] * weight[j];
        for (let k = 0; k < 3; k++) to[i * 3 + k] += BLUR[q + 3] * from[j * 3 + k];
      }
    }
    [from, weight] = [to, sums];
  }
  return from.map((v, i) => (weight[Math.floor(i / 3)] > 1e-6 ? v / weight[Math.floor(i / 3)] : 0));
}

/** A place between four cells of the lighting grid. */
const cell = { i: 0, fx: 0, fy: 0 };

/** `x` and `y` run from 0 to 1 across the picture. Sets the place for onGrid. */
function placeOnGrid(x: number, y: number): void {
  const u = Math.max(0, Math.min(LIGHT_GRID - 1.001, x * LIGHT_GRID - 0.5));
  const v = Math.max(0, Math.min(LIGHT_GRID - 1.001, y * LIGHT_GRID - 0.5));
  const a = Math.floor(u);
  const b = Math.floor(v);
  cell.i = (b * LIGHT_GRID + a) * 3;
  cell.fx = u - a;
  cell.fy = v - b;
}

function onGrid(values: Float32Array, k: number): number {
  const { fx, fy } = cell;
  const i = cell.i + k;
  const row = LIGHT_GRID * 3;
  return (values[i] * (1 - fx) + values[i + 3] * fx) * (1 - fy) + (values[i + row] * (1 - fx) + values[i + row + 3] * fx) * fy;
}

/** How far a place is into its pixel. */
const part = { fx: 0, fy: 0 };

/** Where the pixel at a place starts in the picture's colours. Sets the place for between. */
function pixelAt({ size }: View, u: number, v: number): number {
  const a = Math.floor(u);
  const b = Math.floor(v);
  part.fx = u - a;
  part.fy = v - b;
  return (b * size + a) * 3;
}

function between(rgb: Uint8ClampedArray, i: number, row: number): number {
  const { fx, fy } = part;
  return (rgb[i] * (1 - fx) + rgb[i + 3] * fx) * (1 - fy) + (rgb[i + row] * (1 - fx) + rgb[i + row + 3] * fx) * fy;
}

/** Where the least good of a point's samples is, or an empty place. */
function worst(samples: Float32Array, point: number): number {
  let lowest = point * VOTERS * 4;
  for (let v = 1; v < VOTERS; v++) if (samples[(point * VOTERS + v) * 4] < samples[lowest]) lowest = (point * VOTERS + v) * 4;
  return lowest;
}

/** The samples of one point, best first, and room to sort in. */
interface Voters {
  worth: Float64Array;
  colour: Float64Array;
  sorted: Float64Array;
}

/** Leans on the closest, most square-on pictures, and leaves out a colour the others disagree with, such as a highlight. False when the point has no samples. */
function settle(samples: Float32Array, point: number, { worth, colour, sorted }: Voters, out: Float32Array, least: number): boolean {
  let n = 0;
  for (let v = 0; v < VOTERS; v++) {
    const from = (point * VOTERS + v) * 4;
    const good = samples[from];
    if (!(good > 0)) continue;
    let to = n++;
    for (; to > 0 && worth[to - 1] < good; to--) {
      worth[to] = worth[to - 1];
      for (let k = 0; k < 3; k++) colour[to * 3 + k] = colour[to * 3 - 3 + k];
    }
    worth[to] = good;
    for (let k = 0; k < 3; k++) colour[to * 3 + k] = samples[from + 1 + k];
  }
  if (!n) return false;
  while (worth[n - 1] < worth[0] * least) n--;
  const r = middle(colour, 0, n, sorted);
  const g = middle(colour, 1, n, sorted);
  const b = middle(colour, 2, n, sorted);
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let total = 0;
  for (let v = 0; v < n * 3; v += 3) {
    const off = (colour[v] - r) ** 2 + (colour[v + 1] - g) ** 2 + (colour[v + 2] - b) ** 2;
    const w = (worth[v / 3] / worth[0]) ** 4 * Math.exp(-off * 30) + 1e-9;
    total += w;
    sumR += w * colour[v];
    sumG += w * colour[v + 1];
    sumB += w * colour[v + 2];
  }
  out[point * 3] = sumR / total;
  out[point * 3 + 1] = sumG / total;
  out[point * 3 + 2] = sumB / total;
  return true;
}

/** The middle one of `n` colours, of an even number the lower one. */
function middle(colour: Float64Array, k: number, n: number, sorted: Float64Array): number {
  for (let v = 0; v < n; v++) {
    const value = colour[v * 3 + k];
    let to = v;
    for (; to > 0 && sorted[to - 1] > value; to--) sorted[to] = sorted[to - 1];
    sorted[to] = value;
  }
  return sorted[(n - 1) >> 1];
}
