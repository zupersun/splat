import { cross, dot, plus, randomRow, scale, unit, type Splat, type Vector } from '../splats.ts';
import { metalAt, type Shape } from './shape.ts';

/** How far a splat may stand off the surface at its end. This decides how smooth round parts are, and how many it takes. */
const LOOSE = 0.0035;
/** The smallest and the largest reach, across and along. */
export const [SMALLEST, WIDEST, LONGEST] = [0.008, 0.032, 0.13];
/** A finished splat ends this many times its reach away from its middle. See FIRM in draw.ts. */
const SEEN = 1.7;
/** Nothing may stay farther than the first from the nearest splat, and new ones are tried at the second, in their reach. */
const [COVERED, NEXT] = [1.12, 1.36];
/** A splat covers only what faces nearly the same way (the cosine). Seen from the side it would not hide the rest. */
const SAME_WAY = 0.9;
/** For the last little gaps. */
const TINY = 0.005;
/** How unevenly a surface may bend, and its light change, under one splat. One that lies half on a rounded edge would hide its shine. */
const UNEVEN = 0.12;
/** The same for a mirror and for glass, where every unevenness bends what it reflects. */
const UNEVEN_MIRROR = 0.03;
const uneven = (shape: Shape, place: Vector) => UNEVEN + (UNEVEN_MIRROR - UNEVEN) * (shape.clear ? 1 : metalAt(shape, place));
/** Light changes no more than this from the middle of a splat to its reach. In a crease it would go on to glow at the end. */
const FADING = 0.3;
/** The same where the tint is all fine detail, which would show as stripes. */
const FINE_FADING = 0.06;
/** How much the tint may change its hue under one splat, which has only one. */
const HUES = 0.05;
/** The same for how clear glass is. What is seen through it would jump at the edges of splats otherwise. */
const CLEARER = 0.1;
/** Up to here a splat hides all that is behind it. */
const FIRM = 1.3;
/** How close together the edge of a splat is searched for gaps next to it. */
const GAPS = 0.016;
/**
 * Splats within the first distance of where two colours meet are moved to the second, where
 * their firm part ends just there. In a row like that they draw a straight line.
 */
const [BORDER, AT_BORDER] = [0.022, 0.0104];
/** Shadow comes from what is within this distance. The darkest place keeps this much of its colour. */
const [SHADOW, DARKEST] = [0.7, 0.1];
/** Where less light than this gets, nothing is laid: on black nobody can tell. */
const UNSEEN = 0.2;

/**
 * Covers any shape with splats that hide all that is behind them: wide ones where it is plain,
 * and thin ones that lie along its edges and where two colours meet.
 */
export function cover(shape: Shape): Splat[] {
  const random = randomRow(5);
  const laid: Splat[] = [];
  const cells = new Map<string, Splat[]>();

  const isCovered = (place: Vector, out: Vector, within = COVERED) => {
    for (const splat of cells.get(place.map((value) => Math.floor(value / CELL)).join()) ?? []) {
      const gap = plus(place, scale(splat.place, -1));
      const across = cross(splat.out, splat.along);
      if ((dot(gap, splat.along) / splat.length) ** 4 + (dot(gap, across) / splat.width) ** 4 < within ** 4 && Math.abs(dot(gap, splat.out)) < 2 * LOOSE && dot(out, splat.out) > SAME_WAY) return true;
    }
    return false;
  };

  const open: Vector[] = [];
  /** Lays one near this place, if there is room and it can be seen. */
  const lay = (near: Vector) => {
    let found = onSurface(shape, near);
    if (!found || shape.isHidden?.(found.place) || isCovered(found.place, found.out)) return;
    const light = openness(shape, found.place, found.out);
    if (light < UNSEEN) return;
    let tiny = false;
    const moved = toBorder(shape, found);
    if (moved) {
      // One between a row and the border would stick out, so it always goes into the row.
      const inRow = isCovered(moved.place, moved.out);
      const between = moved.far < AT_BORDER;
      if (between && isCovered(found.place, found.out, FIRM)) return;
      // Where borders meet, going into the row may not help. Then a tiny one has to do.
      tiny = between && isCovered(moved.place, moved.out, 0.1);
      if (!tiny && (between || !inRow)) found = moved;
    }
    const { place, out } = found;
    let { along, length, width } = tiny ? { along: frame(out)[0], length: TINY, width: TINY } : fit(shape, place, out);
    const across = cross(out, along);
    // Glass lets the light through.
    const shade = (at: Vector, way: Vector) => {
      if (shape.clear) return 1;
      const direct = DARKEST + (1 - DARKEST) * Math.min(1, openness(shape, at, way) * 1.08);
      return direct + (1 - direct) * (shape.bounce?.(at) ?? 0);
    };
    /** The same with what the tint does to it. */
    const bright = (at: Vector, way: Vector) => (shape.tint ? dot(shape.tint(at), [1 / 3, 1 / 3, 1 / 3]) : 1) * shade(at, way);
    const here = bright(place, out);
    const own = shape.colour(place, out).join();
    // Where the tint is all fine detail, no splat could be small enough to be even. They are all small there instead.
    const isFine = (shape.finest?.(place) ?? WIDEST) < WIDEST;
    const fading = isFine ? FINE_FADING : FADING;
    /** How `out` and the light change up to there, or null if they do not change evenly. */
    const change = (way: Vector, far: number) => {
      const ends = [-1, 1].flatMap((side) => {
        const end = onSurface(shape, plus(place, scale(way, side * far)));
        // Beside a crease the smallest may end on what stands there, which has a slope and light of its own.
        if (!end || (far === SMALLEST && shape.colour(end.place, end.out).join() !== own)) return [];
        return [{ out: end.out, tint: shape.tint?.(end.place), clear: shape.clear?.(end.place) ?? 0, turned: scale(plus(end.out, scale(out, -1)), side), fade: side * Math.min(fading, Math.max(-fading, Math.log(bright(end.place, end.out) / here))) }];
      });
      const [from, to] = ends;
      if (far > SMALLEST && (!from || !to || unevenness(from.out, out, to.out) > uneven(shape, place) || (!isFine && (Math.abs(to.fade - from.fade) > (shape.uneven ?? UNEVEN) || hues(from.tint, to.tint) > HUES)) || Math.abs(from.clear - to.clear) > CLEARER)) return null;
      const by = 1 / Math.max(1, ends.length);
      return { turned: ends.reduce<Vector>((sum, { turned }) => plus(sum, scale(turned, by)), [0, 0, 0]), fade: ends.reduce((sum, { fade }) => sum + fade * by, 0) };
    };
    let [lengthways, sideways] = [change(along, length), change(across, width)];
    while (!lengthways) lengthways = change(along, (length = Math.max(SMALLEST, length / 1.4)));
    while (!sideways) sideways = change(across, (width = Math.max(SMALLEST, width / 1.4)));
    const bend: Vector = [dot(lengthways.turned, along), dot(sideways.turned, across), dot(lengthways.turned, across)];
    const tint = shape.tint?.(place) ?? [1, 1, 1];
    const colour = scale(shape.colour(place, out), shade(place, out)).map((value, i) => value * tint[i]!) as Vector;
    const splat: Splat = { place, out, along, length, width, colour, bend, fade: [lengthways.fade, sideways.fade], metal: metalAt(shape, place), clear: shape.clear?.(place) ?? 0 };
    laid.push(splat);
    // Into every cell that it covers a part of.
    const around = place.map((value, axis) => {
      const far = COVERED * Math.hypot(along[axis]! * length, across[axis]! * width) + 0.02 * Math.abs(splat.out[axis]!);
      return [Math.floor((value - far) / CELL), Math.floor((value + far) / CELL)];
    }) as [number, number][];
    for (let x = around[0]![0]; x <= around[0]![1]; x++) for (let y = around[1]![0]; y <= around[1]![1]; y++) for (let z = around[2]![0]; z <= around[2]![1]; z++) {
      const key = `${x},${y},${z}`;
      const there = cells.get(key);
      if (there) there.push(splat);
      else cells.set(key, [splat]);
    }
    open.push(...ring(splat, NEXT, 8));
  };
  const spread = () => {
    for (let next = open.pop(); next; next = open.pop()) lay(next);
  };

  // From a few places outwards.
  for (let i = 0; i < 3000; i++) {
    lay([random() - 0.5, random() - 0.5, random() - 0.5].map((value) => value * 3.4) as Vector);
    spread();
  }
  // Every gap that is left has the edge of a splat around it.
  for (let i = 0; i < laid.length; i++) {
    const splat = laid[i]!;
    for (const place of ring(splat, COVERED * 1.03, 8 + Math.ceil((4 * (splat.length + splat.width)) / GAPS))) {
      if (!isCovered(place, splat.out)) lay(place);
    }
    spread();
  }
  return laid;
}

/** Places around a splat, this many times its reach away. */
function ring({ place, out, along, length, width }: Splat, far: number, count: number): Vector[] {
  const across = cross(out, along);
  return Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * 2 * Math.PI;
    // With corners, as it is drawn.
    const [a, b] = [Math.cos(angle), Math.sin(angle)];
    const size = far / (a ** 4 + b ** 4) ** 0.25;
    return plus(place, plus(scale(along, a * length * size), scale(across, b * width * size)));
  });
}

const CELL = 0.06;

/** The place at the right distance from where the colour changes, if that is near. */
function toBorder(shape: Shape, { place, out }: { place: Vector; out: Vector }): { place: Vector; out: Vector; far: number } | null {
  const [first, second] = frame(out);
  const colour = shape.colour(place, out).join();
  let nearest: { way: Vector; far: number } | null = null;
  for (let i = 0; i < 32; i++) {
    const angle = (i / 32) * 2 * Math.PI;
    const way = plus(scale(first, Math.cos(angle)), scale(second, Math.sin(angle)));
    const same = (far: number) => {
      const there = onSurface(shape, plus(place, scale(way, far)));
      return !there || shape.colour(there.place, there.out).join() === colour;
    };
    let near = 0;
    let far: number = nearest?.far ?? BORDER;
    if (same(far)) continue;
    for (let half = 0; half < 8; half++) {
      const middle = (near + far) / 2;
      if (same(middle)) near = middle;
      else far = middle;
    }
    nearest = { way, far };
  }
  const moved = nearest && onSurface(shape, plus(place, scale(nearest.way, nearest.far - AT_BORDER)));
  return moved && { ...moved, far: nearest!.far };
}

/** Two directions across this one. */
function frame(out: Vector): [Vector, Vector] {
  const first = unit(cross(out, Math.abs(out[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
  return [first, cross(out, first)];
}

function onSurface(shape: Shape, near: Vector): { place: Vector; out: Vector } | null {
  let place = near;
  for (let i = 0; i < 12; i++) {
    const distance = shape.distance(place);
    if (Math.abs(distance) < 1e-4) return { place, out: unit(slope(shape, place)) };
    if (distance > 0.6) return null;
    const way = slope(shape, place);
    const steep = dot(way, way);
    if (steep < 1e-3) return null;
    place = plus(place, scale(way, (-distance / steep) * 0.9));
  }
  return null;
}

/** Which way leads away from the surface, and how steeply. Four looks around are enough for that. */
function slope(shape: Shape, [x, y, z]: Vector): Vector {
  const step = 0.0008;
  const a = shape.distance([x + step, y - step, z - step]);
  const b = shape.distance([x - step, y - step, z + step]);
  const c = shape.distance([x - step, y + step, z - step]);
  const d = shape.distance([x + step, y + step, z + step]);
  const by = 1 / (4 * step);
  return [(a - b - c + d) * by, (c - a - b + d) * by, (b - a - c + d) * by];
}

/** How different two tints are, apart from how bright they are. */
function hues(a: Vector = [1, 1, 1], b: Vector = [1, 1, 1]): number {
  const [bright, other] = [a, b].map((tint) => (tint[0] + tint[1] + tint[2]) / 3) as [number, number];
  return Math.max(...a.map((value, i) => Math.abs(value / bright - b[i]! / other)));
}

/** How far the middle one of three directions is from halfway between the others. On an even bend that is 0. */
function unevenness(from: Vector, middle: Vector, to: Vector): number {
  const sum = plus(from, to);
  return Math.hypot(...plus(sum, scale(middle, -dot(sum, middle))));
}

/** The same for the corners of the narrowest: those lie across the start of a rounded edge anyway, and shorter ones would too. */
const NARROW = 0.3;
const WAYS = 16;

/** The longest piece that still lies on the surface there and on one colour, and as wide as it can be then. */
function fit(shape: Shape, place: Vector, out: Vector): { along: Vector; length: number; width: number } {
  const [first, second] = frame(out);
  const colour = shape.colour(place, out).join();
  const way = (angle: number) => plus(scale(first, Math.cos(angle)), scale(second, Math.sin(angle)));
  const faces = (at: Vector) => {
    const off = shape.distance(at);
    if (Math.abs(off) >= LOOSE) return null;
    // This close to the surface everything faces the same way as it, so there is no need to go down to it.
    const there = unit(slope(shape, at));
    return shape.colour(plus(at, scale(out, -off)), there).join() === colour ? there : null;
  };
  /** Whether it can lie there and as far the other way. */
  const lies = (step: Vector, most = uneven(shape, place)) => {
    const from = faces(plus(place, scale(step, -1)));
    const to = from && faces(plus(place, step));
    return !!to && unevenness(from, out, to) < most;
  };
  const reach = (angle: number, most: number) => {
    const towards = way(angle);
    let size = SMALLEST;
    for (let next = size; ; next = Math.min(most, next * 1.2)) {
      if (![0.55, 1].every((share) => lies(scale(towards, share * SEEN * next)))) return size;
      size = next;
      if (size === most) return size;
    }
  };
  // Along an edge it is long only when it points exactly that way.
  let [angle, length] = [0, 0];
  const [longest, widest] = [LONGEST, WIDEST].map((most) => Math.min(most, shape.finest?.(place) ?? most)) as [number, number];
  const attempt = (next: number) => {
    const size = reach(next, longest);
    if (size > length * 1.01) [angle, length] = [next, size];
  };
  for (let i = 0; i < WAYS; i++) attempt((i / WAYS) * Math.PI);
  for (const step of [0.1, 0.05, 0.025, 0.012]) {
    const from = angle;
    attempt(from + step);
    attempt(from - step);
  }
  const [along, across] = [way(angle), way(angle + Math.PI / 2)];
  let width = Math.min(length, reach(angle + Math.PI / 2, widest));
  // On plain parts it stays short, because every splat is a dot where a finger opens the object.
  if (width > WIDEST * 0.7) length = Math.min(length, WIDEST * 1.2);
  // Its corners have to lie on the surface too, and all of its edge: something small may stand beside a long one.
  const most = () => (width > SMALLEST ? uneven(shape, place) : NARROW);
  const at = (share: number, side: number) => plus(scale(along, share * SEEN * length), scale(across, side * CORNER * SEEN * width));
  const fits = () => {
    if (![1, -1].every((side) => lies(at(CORNER, side), most()))) return false;
    const steps = Math.ceil((SEEN * length) / BESIDE);
    for (let i = 1; i < steps; i++) if (![1, -1].every((side) => lies(at(i / steps, side), most()))) return false;
    return true;
  };
  while (!fits()) {
    if (width > SMALLEST) width = Math.max(SMALLEST, width / 1.2);
    else if (length > SMALLEST) length = Math.max(SMALLEST, length / 1.2);
    else break;
  }
  return { along, length, width };
}
/** How far its corners reach, as a share of its sides. */
const CORNER = 0.68;
/** How close together the edge of a long one is looked at. */
const BESIDE = 0.02;

/** How much light from all around gets there, from 0 to 1. */
function openness(shape: Shape, place: Vector, out: Vector): number {
  const [first, second] = frame(out);
  let open = 0;
  for (let i = 0; i < RAYS; i++) {
    const wide = Math.sqrt((i + 0.5) / RAYS);
    const angle = i * 2.39996;
    const way = plus(scale(out, Math.sqrt(1 - wide * wide)), plus(scale(first, wide * Math.cos(angle)), scale(second, wide * Math.sin(angle))));
    let gone = 0.004;
    for (let step = 0; step < 60 && gone < SHADOW; step++) {
      const room = shape.distance(plus(plus(place, scale(out, 0.002)), scale(way, gone)));
      if (room < 0.0008) break;
      gone += Math.max(0.002, room * 0.9);
    }
    open += gone >= SHADOW ? 1 : (gone / SHADOW) ** 2;
  }
  return open / RAYS;
}
const RAYS = 48;
