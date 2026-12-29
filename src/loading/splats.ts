export type Vector = [number, number, number];

/** One soft, flat ellipse in space. Objects fit in a ball of radius √3 around the middle. */
export interface Splat {
  place: Vector;
  /** Away from the object, with length 1. The ellipse lies flat across it. */
  out: Vector;
  /** Which way it is long, with length 1 and at a right angle to `out`. */
  along: Vector;
  /** How far it reaches along that, and across. */
  length: number;
  width: number;
  colour: Vector;
  /**
   * How much `out` leans over from its middle to its reach: along it when going along, across it when
   * going across, and across it when going along. Neighbours on round parts then look alike where they meet.
   */
  bend: Vector;
  /** How much brighter it is there, as the logarithm of how many times: next to a gap, light falls by similar factors. */
  fade: [number, number];
  /** How much it reflects its surroundings instead of showing its own colour, from 0 to 1. */
  metal: number;
  /** 0 for what cannot be seen through. Glass has more: a little for a thin wall, 1 for a thick piece, which bends all that is behind it. */
  clear: number;
}

/** Where in the numbers of a splat it stands when its place takes its turn in the later steps, from 0 to 1. */
export const TURN = 15;
/** What stands there for a point that belongs to nothing. */
export const STRAY = -1;

/** Where it stands which splat starts as the point of its place: it has this much more there than how much of a mirror it is. */
export const LEADS = 2;
/** For glass, how clear it is stands there instead, and this much more. */
export const GLASS = 4;
/** Where in the numbers of a splat all that stands. */
const MATERIAL = 19;
/** Whether there is glass among them. */
export function hasGlass(splats: Float32Array): boolean {
  for (let at = MATERIAL; at < splats.length; at += FIELDS) if (splats[at]! >= GLASS) return true;
  return false;
}

/** How far the viewer is from the object's middle, in the object's units. */
export const EYE = 7.5;

/** Numbers per splat in the list for the graphics chip, in groups of four. */
export const FIELDS = 32;
/** How far the points of the cloud are apart, and how large a piece of the object shares its first colour. */
const [POINTS, PATCHES] = [0.115, 0.34];
const STRAYS = 170;
/** In how many chunks the surface forms. About half of them can be seen from any side. */
const CHUNKS = 16;

/**
 * All that is needed to show how an object is made: its splats, and the cloud of points
 * that they grow from.
 */
export function construction(object: Splat[]): Float32Array {
  const random = randomRow(3);
  const points = gather(object, POINTS);
  const patches = gather(object, PATCHES);
  const rows: number[][] = [];
  const add = (turn: number, splat: Splat, leads: boolean, found: number, point: Group = splat, first = splat.colour) => {
    const { place, along, length, out, width, colour, bend, fade, metal, clear } = splat;
    rows.push([...place, random(), ...along, length, ...out, width, ...colour, turn, ...point.place, (leads ? LEADS : 0) + (clear ? GLASS + clear : metal), ...point.colour, found, ...first, bend[2], bend[0], bend[1], ...fade]);
  };

  // The points turn up anywhere, the surface in chunks.
  const all = [...new Set(points)];
  const found = new Map(all.map((point) => [point, random()]));
  const turns = inChunks(all, random);

  const leading = new Set<Group>();
  object.forEach((splat, i) => {
    const point = points[i]!;
    const leads = !leading.has(point);
    leading.add(point);
    add(turns.get(point)!, splat, leads, found.get(point)!, point, patches[i]!.colour);
  });

  // Every real cloud has points that belong to nothing. They are thrown out later.
  for (let i = 0; i < STRAYS; i++) {
    const place = scale(unit([random() - 0.5, (random() - 0.5) * 0.8, random() - 0.5]), 1.5 + 1.1 * random());
    const grey = 0.25 + 0.4 * random();
    add(STRAY, { place, out: [0, 0, 1], along: [1, 0, 0], length: 0.01, width: 0.01, colour: [grey, grey, grey], bend: [0, 0, 0], fade: [0, 0], metal: 0, clear: 0 }, true, random());
  }
  return new Float32Array(rows.flat());
}

/** Splats close to each other on the same side: their middle and their mixed colour. */
interface Group {
  place: Vector;
  colour: Vector;
}

/** For every splat the group that it is in. The groups are about `size` across. */
function gather(splats: Splat[], size: number): Group[] {
  const sums = new Map<string, { place: Vector; colour: Vector; weight: number }>();
  const keys = splats.map(({ place, out, colour, length, width }) => {
    const key = [...place.map((value) => Math.floor(value / size + 0.5)), ...out.map(Math.round)].join();
    const sum = sums.get(key) ?? { place: [0, 0, 0], colour: [0, 0, 0], weight: 0 };
    const weight = length * width;
    sums.set(key, { place: plus(sum.place, scale(place, weight)), colour: plus(sum.colour, scale(colour, weight)), weight: sum.weight + weight });
    return key;
  });
  const groups = new Map([...sums].map(([key, { place, colour, weight }]) => [key, { place: scale(place, 1 / weight), colour: scale(colour, 1 / weight) }]));
  return keys.map((key) => groups.get(key)!);
}

/**
 * When every point takes its turn, from 0 to 1. A few chunks begin one after the other, far
 * from those before, and each grows until it meets the rest.
 */
function inChunks(points: Group[], random: () => number): Map<Group, number> {
  const chunks: { middle: Vector; start: number; pace: number }[] = [];
  const gap = (a: Vector, b: Vector) => Math.hypot(...plus(a, scale(b, -1)));
  for (let i = 0; i < CHUNKS; i++) {
    const tries = Array.from({ length: 12 }, () => points[Math.floor(random() * points.length)]!.place);
    const room = (place: Vector) => Math.min(...chunks.map(({ middle }) => gap(middle, place)));
    const middle = tries.reduce((best, place) => (room(place) > room(best) ? place : best));
    chunks.push({ middle, start: (i + 0.6 * random()) / CHUNKS, pace: 0.5 + 0.3 * random() });
  }
  const turns = points.map(({ place }) => Math.min(...chunks.map(({ middle, start, pace }) => start + pace * gap(middle, place))) + 0.03 * random());
  const [first, last] = [Math.min(...turns), Math.max(...turns)];
  return new Map(points.map((point, i) => [point, (turns[i]! - first) / (last - first)]));
}

/**
 * Puts the numbers of the splats in `order`, the farthest first, as they have to be drawn.
 */
export class Sorter {
  readonly order: Uint32Array;
  private readonly keys: Uint16Array;
  private readonly starts = new Uint32Array(STEPS + 1);

  private readonly splats: Float32Array;

  constructor(splats: Float32Array) {
    this.splats = splats;
    this.order = new Uint32Array(splats.length / FIELDS);
    this.keys = new Uint16Array(this.order.length);
  }

  /** The direction is that of the viewer, seen from the object. */
  sort([x, y, z]: Vector): Uint32Array {
    const { splats, order, keys, starts } = this;
    starts.fill(0);
    for (let i = 0, at = 0; i < keys.length; i++, at += FIELDS) {
      const depth = splats[at]! * x + splats[at + 1]! * y + splats[at + 2]! * z + (splats[at + MATERIAL]! >= GLASS ? NEARER : 0);
      const key = Math.min(STEPS - 1, Math.max(0, Math.floor((depth / 8 + 0.5) * STEPS)));
      keys[i] = key;
      starts[key + 1]!++;
    }
    for (let key = 0; key < STEPS; key++) starts[key + 1]! += starts[key]!;
    for (let i = 0; i < keys.length; i++) order[starts[keys[i]!]!++] = i;
    return order;
  }
}
const STEPS = 4096;
/** What is in a glass lies so close behind it that a long splat's middle may be nearer than that of the glass before it. */
const NEARER = 0.08;

/** The same row of random numbers every time (mulberry32), below 1 also once it is stored in 32 bits. */
export function randomRow(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 8) / 2 ** 24;
  };
}

export const scale = ([x, y, z]: Vector, by: number): Vector => [x * by, y * by, z * by];
export const plus = (a: Vector, b: Vector): Vector => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vector, b: Vector): Vector => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a: Vector) => scale(a, 1 / Math.hypot(...a));
