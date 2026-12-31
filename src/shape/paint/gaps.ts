// What to do with parts of the surface that no picture shows.

import type { Paint } from './paint';
import type { Place } from '../place';
import type { Points } from '../surface/surface';
import { percentile } from '../vec';

/** For the back of flat things, which was never filmed: plainly not a colour of the object, but not an eyesore. */
export const UNFILMED = [0.16, 0.16, 0.17];
/** Only points this close to the lowest ones, in steps, are the side it stands on. */
const BASE = 5;
/** And only what faces down by this cosine. The rounded rim takes the colour above it, so that the plain part ends in a clean line and shows from below only. */
const DOWN = -0.8;
/** With more than this share of it filmed, it is a side like the others. */
const FILMED = 0.5;
/** The plain colour of that side, and of others that nobody filmed: the colours around it, this much of them left, and this dark, like a shadow, but never darker than the last. */
const TINT = 0.4;
const SHADE = 0.45;
const DARKEST = 0.16;
/**
 * An unfilmed area larger than this share of the surface is a side that nobody filmed, not a
 * gap. With 0.2, the back of a mug that was filmed from one side only was smeared with its print.
 */
const WHOLE_SIDE = 0.05;
/** Colour creeps this many neighbourhoods into a gap. On a side it fades into the plain colour that soon, which is about 6% of an object's size. */
const REACH = 40;
const FADE = 12;
/** Facing another way by a right angle counts like this many steps of distance, squared. So two sides meet in the middle of the edge between them. */
const TURN = 9;
/** Points up to so many neighbourhoods from a gap are filled in too, as far as their own colour is not sure. */
const DOUBTED = 2;
/** But only when surer colours reach them in so many rounds. A thin strap has none, and its own are the best there are. */
const SOON = 4;
/** Rounds until that line lies still. */
const SETTLE = 2;
/** Rounds of evening out what was filled in, among colours that differ by less than this. Where they differ more, two sides meet, unless both came from the same side: then they may differ by more. */
const EVENING = 4;
const ALIKE = 0.15;
const ON_ONE_SIDE = 1;
/**
 * Where two colours meet in what was filled in, the line between them follows the ragged ends of what was filmed. So a point
 * goes over to the other colour when more of what is around it has that, in so many rounds. Colours further apart than this
 * are two. What is this many steps away counts for little. In the end the line lies between the points, not from one to the
 * next, or it would show the steps of the grid: colours mix over this many steps, as they do along edges that were filmed.
 */
const STRAIGHTENING = 12;
const TWO = 0.15;
const WIDE = 2.5;
const SOFT = 2;
const HARDLY = 0.05;
/** One number for a cell. Far fewer cells than this lie along any side of an object. */
const ALONG = 2 ** 17;
const keyOf = (x: number, y: number, z: number) => (x * ALONG + y) * ALONG + z;
/** From a cell to those around it, itself included. */
const STEPS = [-1, 0, 1].flatMap((x) => [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((z) => keyOf(x, y, z))));

/**
 * Small gaps take the colour of the nearest filmed place that faces the same way. With an average
 * of all around, the edge between two sides looked frayed. The side the object stands on gets a plain
 * colour, and so does any other that nobody filmed. What it looks like would be a guess,
 * but left open the object was a broken shell from behind. Returns the share of the
 * surface in such other sides.
 */
export function fillGaps({ count, at, facing }: Points, paint: Paint, { up }: Pick<Place, 'up'>, step: number): number {
  const { colour, sure } = paint;
  const shownAtAll = paint.filmed;
  const height = new Float32Array(count);
  for (let i = 0; i < count; i++) height[i] = at[i * 3] * up[0] + at[i * 3 + 1] * up[1] + at[i * 3 + 2] * up[2];
  const lowest = percentile(height, 0.01);
  const isBase = (i: number) => height[i] < lowest + step * BASE && facing[i * 3] * up[0] + facing[i * 3 + 1] * up[1] + facing[i * 3 + 2] * up[2] < DOWN;

  const cells = new Map<number, number>();
  const members: number[][] = [];
  const keys: number[] = [];
  const cellOf = new Int32Array(count);
  for (let i = 0; i < count; i++) {
    const key = keyOf(Math.floor(at[i * 3] / (step * 2)), Math.floor(at[i * 3 + 1] / (step * 2)), Math.floor(at[i * 3 + 2] / (step * 2)));
    let c = cells.get(key);
    if (c === undefined) {
      cells.set(key, (c = members.length));
      members.push([]);
      keys.push(key);
    }
    members[c].push(i);
    cellOf[i] = c;
  }
  const around: (number[] | undefined)[] = [];
  /** The cells next to one, itself included. */
  const nextTo = (c: number) => (around[c] ??= STEPS.map((away) => cells.get(keys[c] + away)).filter((n) => n !== undefined));

  const base = new Uint8Array(count);
  const filled: number[] = [];
  /** Cells that were filmed all over, and so were those around them: 1, or 2 when not. 0 is not known yet. */
  const whole = new Uint8Array(members.length);
  const calmed = new Map<number, number[]>();
  /** How much of the plain colour there is in the colour that crept in. */
  const plainness = new Float32Array(count);
  /** Cells in which something got its colour in the last round. Only next to those can anything change. */
  let fresh = new Set<number>();
  let [below, shown] = [0, 0];
  for (let i = 0; i < count; i++) {
    if (!isBase(i)) continue;
    below++;
    if (shownAtAll[i]) shown++;
    else base[i] = 1;
  }
  // Someone turned the object over and filmed that side too, so what is missing of it is a gap like any other.
  if (shown > below * FILMED) base.fill(0);
  const onSide = marked(unfilmedAreas((i) => !base[i]).filter((area) => area.length > count * WHOLE_SIDE));
  /** Gaps that lead on to a side nobody filmed. No surer colour comes from there, and no line has to be drawn. */
  const open = marked(unfilmedAreas(() => true).filter((area) => area.length > count * WHOLE_SIDE || area.some((i) => base[i])));
  const filmed = sure ? withoutDoubted(sure) : shownAtAll;
  /** The own colours of those left out for that. */
  const own = sure && colour.slice();
  const coloured = filmed.slice();
  /** The filmed point that each got its colour from. */
  const source = Int32Array.from(filmed, (v, i) => (v ? i : -1));
  for (let i = 0; i < count; i++) if (filmed[i]) fresh.add(cellOf[i]);
  for (let round = 0; round < REACH && (fresh.size || round <= SOON); round++) {
    if (round === SOON) {
      for (let i = 0; i < count; i++) {
        if (!shownAtAll[i] || coloured[i]) continue;
        filmed[i] = coloured[i] = 1;
        source[i] = i;
        fresh.add(cellOf[i]);
      }
    }
    const found: [number, number][] = [];
    for (const c of new Set([...fresh].flatMap(nextTo))) {
      for (const i of members[c]) {
        if (coloured[i] || base[i] || (round >= FADE && onSide[i])) continue;
        const nearest = nearestTo(i);
        if (nearest >= 0) found.push([i, nearest]);
      }
    }
    fresh = new Set();
    for (const [i, from] of found) {
      source[i] = from;
      filled.push(i);
      coloured[i] = 1;
      if (onSide[i]) plainness[i] = (round + 1) / (FADE + 1);
      fresh.add(cellOf[i]);
    }
  }
  // Colour from the other side may have come nearer since.
  for (let round = 0; round < SETTLE; round++) for (const i of filled) source[i] = nearestTo(i);
  for (const i of filled) {
    let rgb = calmed.get(source[i]);
    if (!rgb) calmed.set(source[i], (rgb = calm(source[i])));
    colour.set(rgb, i * 3);
  }
  for (let round = 0; round < EVENING; round++) evenOut();
  straighten(filled.filter((i) => !open[i]));
  if (sure && own) for (const i of filled) if (shownAtAll[i]) for (let k = 0; k < 3; k++) colour[i * 3 + k] += sure[i] ** 2 * (own[i * 3 + k] - colour[i * 3 + k]);
  if (sure) for (const i of filled) shownAtAll[i] = 0;
  shade();
  return onSide.reduce((sum, v) => sum + v, 0) / count;

  /** Which points were filmed well enough. Right beside a gap between filmed parts, others only show a mixture of the object and what is behind it. */
  function withoutDoubted(sure: Float32Array): Uint8Array {
    const out = shownAtAll.slice();
    let near = new Set<number>();
    for (let i = 0; i < count; i++) if (!out[i] && !open[i]) near.add(cellOf[i]);
    for (let round = 0; round < DOUBTED; round++) near = new Set([...near].flatMap(nextTo));
    for (const c of near) for (const i of members[c]) if (sure[i] < 1) out[i] = 0;
    return out;
  }

  /** Of the filmed points that those around one got their colour from, the one that is nearest and faces most alike. -1 when there are none. */
  function nearestTo(i: number): number {
    let [best, least] = [-1, Infinity];
    for (const n of nextTo(cellOf[i])) {
      for (const j of members[n]) {
        const from = coloured[j] ? source[j] : -1;
        if (from < 0 || from === best) continue;
        const x = (at[i * 3] - at[from * 3]) / step;
        const y = (at[i * 3 + 1] - at[from * 3 + 1]) / step;
        const z = (at[i * 3 + 2] - at[from * 3 + 2]) / step;
        const alike = facing[i * 3] * facing[from * 3] + facing[i * 3 + 1] * facing[from * 3 + 1] + facing[i * 3 + 2] * facing[from * 3 + 2];
        const far = x * x + y * y + z * z + TURN * (1 - alike);
        if (far < least) [best, least] = [from, far];
      }
    }
    return best;
  }

  /**
   * The colour beside a gap, at the filmed point nearest to it: from around that point, but not from its very edge.
   * Pictures only just see that, so it is mixed with what is behind it, and one point by itself would be drawn out into a streak.
   */
  function calm(from: number): number[] {
    const wider = new Set(nextTo(cellOf[from]).flatMap(nextTo).flatMap(nextTo));
    const inside = [...wider].filter((n) => (whole[n] ||= nextTo(n).every((c) => members[c].every((j) => filmed[j])) ? 1 : 2) === 1);
    return mean(from, inside) ?? mean(from, nextTo(cellOf[from]))!;
  }

  /** The average of the filmed points in these cells that face like one, leaning on the closest. */
  function mean(from: number, inCells: number[]): number[] | null {
    const sum = [0, 0, 0];
    let total = 0;
    for (const n of inCells) {
      for (const j of members[n]) {
        if (!filmed[j]) continue;
        const alike = facing[from * 3] * facing[j * 3] + facing[from * 3 + 1] * facing[j * 3 + 1] + facing[from * 3 + 2] * facing[j * 3 + 2];
        const far = ((at[from * 3] - at[j * 3]) ** 2 + (at[from * 3 + 1] - at[j * 3 + 1]) ** 2 + (at[from * 3 + 2] - at[j * 3 + 2]) ** 2) / step ** 2;
        const w = Math.max(0, alike) ** 8 / (1 + far) ** 2;
        total += w;
        for (let k = 0; k < 3; k++) sum[k] += w * colour[j * 3 + k];
      }
    }
    return total > 1e-6 ? sum.map((v) => v / total) : null;
  }

  /** Brings every filled point closer to those around it that look much the same. Otherwise what wavers a little along the edge of a gap was drawn out into streaks. */
  function evenOut(): void {
    const calmer = new Float32Array(filled.length * 3);
    filled.forEach((i, place) => {
      let [r, g, b, total] = [0, 0, 0, 0];
      for (const n of nextTo(cellOf[i])) {
        for (const j of members[n]) {
          if (source[j] < 0 || filmed[j]) continue;
          const off = (colour[i * 3] - colour[j * 3]) ** 2 + (colour[i * 3 + 1] - colour[j * 3 + 1]) ** 2 + (colour[i * 3 + 2] - colour[j * 3 + 2]) ** 2;
          const mine = source[i] * 3;
          const other = source[j] * 3;
          const sameSide = Math.max(0, facing[mine] * facing[other] + facing[mine + 1] * facing[other + 1] + facing[mine + 2] * facing[other + 2]) ** 4;
          const w = 1 / (1 + (off / (ALIKE + (ON_ONE_SIDE - ALIKE) * sameSide) ** 2) ** 2);
          total += w;
          r += w * colour[j * 3];
          g += w * colour[j * 3 + 1];
          b += w * colour[j * 3 + 2];
        }
      }
      calmer.set([r / total, g / total, b / total], place * 3);
    });
    filled.forEach((i, place) => colour.set(calmer.subarray(place * 3, place * 3 + 3), i * 3));
  }

  /** Makes the lines between colours in what was filled in short, and so straight. */
  function straighten(between: number[]): void {
    const isOther = (j: number, i: number) => (colour[i * 3] - colour[j * 3]) ** 2 + (colour[i * 3 + 1] - colour[j * 3 + 1]) ** 2 + (colour[i * 3 + 2] - colour[j * 3 + 2]) ** 2 > TWO * TWO;
    const wider = new Map<number, number[]>();
    const known = new Map<number, { near: number[]; worth: number[] }>();
    /** The points around one, and what each counts for. */
    const circle = (i: number) => {
      const c = cellOf[i];
      let there = wider.get(c);
      if (!there) wider.set(c, (there = [...new Set(nextTo(c).flatMap(nextTo))].flatMap((n) => members[n]).filter((j) => coloured[j])));
      let found = known.get(i);
      if (found || !there.some((j) => isOther(j, i))) return found;
      known.set(i, (found = { near: [], worth: [] }));
      for (const j of there) {
        const w = Math.exp(-((at[i * 3] - at[j * 3]) ** 2 + (at[i * 3 + 1] - at[j * 3 + 1]) ** 2 + (at[i * 3 + 2] - at[j * 3 + 2]) ** 2) / (2 * (WIDE * step) ** 2));
        if (w < HARDLY) continue;
        found.near.push(j);
        found.worth.push(w);
      }
      return found;
    };
    let own = 0;
    let other = 0;
    const mean = [0, 0, 0];
    /** Fills `mean` with the other colour closest to a point, and says how much there is of its own and of that. */
    const weigh = (i: number) => {
      own = other = 0;
      const all = circle(i);
      if (!all) return;
      const { near, worth } = all;
      let closest = -1;
      let most = 0;
      for (let n = 0; n < near.length; n++) if (worth[n] > most && isOther(near[n], i)) [closest, most] = [near[n], worth[n]];
      if (closest < 0) return;
      mean.fill(0);
      for (let n = 0; n < near.length; n++) {
        const j = near[n];
        if (!isOther(j, i)) own += worth[n];
        else if (!isOther(j, closest)) {
          other += worth[n];
          for (let k = 0; k < 3; k++) mean[k] += worth[n] * colour[j * 3 + k];
        }
      }
      for (let k = 0; k < 3; k++) mean[k] /= other;
    };
    /** Gives points their new colours, all at once. They come as the point and its three numbers. */
    const change = (list: number[]) => { for (let n = 0; n < list.length; n += 4) for (let k = 0; k < 3; k++) colour[list[n] * 3 + k] = list[n + 1 + k]; };
    let active = between;
    for (let round = 0; round < STRAIGHTENING; round++) {
      const goOver: number[] = [];
      const beside: number[] = [];
      for (const i of active) {
        weigh(i);
        if (other) beside.push(i);
        if (other > own) goOver.push(i, ...mean);
      }
      change(goOver);
      active = beside;
      if (!goOver.length) break;
    }
    const softer: number[] = [];
    for (const i of active) {
      weigh(i);
      // How much of the other colour there is around tells how far away the line is. Close by, nearly in proportion.
      const away = ((own - other) / (own + other)) * WIDE * Math.sqrt(Math.PI / 2);
      const share = 0.5 - away / SOFT;
      if (share > 0) softer.push(i, ...mean.map((v, k) => colour[i * 3 + k] + share * (v - colour[i * 3 + k])));
    }
    change(softer);
  }

  /** Gives the sides that nobody filmed their plain colour. */
  function shade(): void {
    const sum = [0, 0, 0];
    let total = 0;
    const near = new Set<number>();
    for (let i = 0; i < count; i++) if (!coloured[i]) for (const c of nextTo(cellOf[i])) near.add(c);
    for (const c of near) {
      for (const i of members[c]) {
        if (!coloured[i]) continue;
        total++;
        for (let k = 0; k < 3; k++) sum[k] += colour[i * 3 + k];
      }
    }
    const grey = (sum[0] + sum[1] + sum[2]) / 3;
    const plain = grey ? sum.map((v) => (1 + (v / grey - 1) * TINT) * Math.max(DARKEST, (grey / total) * SHADE)) : UNFILMED;
    for (let i = 0; i < count; i++) {
      const share = coloured[i] ? plainness[i] : 1;
      if (share) for (let k = 0; k < 3; k++) colour[i * 3 + k] += share * (plain[k] - colour[i * 3 + k]);
    }
  }

  /** The areas that no picture shows, each in one piece, of the points that count. */
  function unfilmedAreas(counts: (i: number) => boolean): number[][] {
    const areas: number[][] = [];
    const known = new Uint8Array(members.length);
    for (let start = 0; start < members.length; start++) {
      const area: number[] = [];
      const queue = [start];
      while (queue.length) {
        const c = queue.pop()!;
        if (known[c]) continue;
        const here = members[c].filter((i) => !shownAtAll[i] && counts(i));
        if (!here.length) continue;
        known[c] = 1;
        for (const i of here) area.push(i);
        queue.push(...nextTo(c));
      }
      if (area.length) areas.push(area);
    }
    return areas;
  }

  function marked(areas: number[][]): Uint8Array {
    const out = new Uint8Array(count);
    for (const area of areas) for (const i of area) out[i] = 1;
    return out;
  }
}
