// Tells on which side of an edge a place lies. The surface is measured a little rounder than
// the object, so near an edge it seems to face partly the other way. How much light is taken
// out of a picture depends on that: a side in shadow kept a dark band along its edge, and a
// lit one got a bright band. In the pictures one side ends sharply where the other begins. So
// their colours say where the edge is, and up to there a side counts as flat.

import type { Points } from '../surface/surface';

/** Width of the cells that the surface is looked at in, in steps. */
const WIDE = 3;
/** So many cells away the flat parts on both sides of an edge may lie. */
const REACH = 7;
/** From this share of that on they count for less. */
const FADES = 0.7;
/** Neighbouring cells of a flat part face alike by more than this cosine, 8 degrees. */
const EVEN = 0.99;
/** Facings further apart than this cosine, 30 degrees, belong to different sides. */
const SAME_SIDE = 0.866;
/** Colours that differ by less than this, from 0 to 1, could be the same. */
const ALIKE = 0.1;
/** The edge is looked for this many steps to each side of where the surface has it, in halves of a step. */
const FAR = 8;
const PLACES = FAR * 4;
/** It is the same edge for this many cells around, because the pictures of one cell say too little. */
const ALONG = 4;
/** How clearly the colours have to change at the edge, where 1 is a clean step. Below this they say nothing. */
const VAGUE = 0.35;
/** From this on they decide. */
const CLEAR = 0.65;
/** The light changes over this many steps from one side to the other. Any edge is a little round, and pictures soften it. */
const SOFT = 5;

/** One in so many points is looked at in every picture. More of them found the same edges. */
const SAMPLE = 3;

/** What a picture shows of the points: writes the colour at one of them, from 0 to 255, and returns what that counts for. 0 when it does not show it. */
export type Look = (point: number, out: Float32Array, to: number) => number;

export interface Rims {
  /** Takes note of what one picture shows. */
  addPicture(shown: Int32Array, look: Look): void;
  /** Which way points of this surface face for the light: like the side they are on. Away from edges, and where the pictures don't tell, it is their own facing. */
  facings(points: Points): Float32Array;
}

export function findRims(points: Points, step: number): Rims {
  const cells = cellsOf(points, step * WIDE);
  const { count, cellOf, find } = cells;
  const edges = edgesIn(cells);
  // How much the colours there belong to the second side, and how much to the first, by how far beyond the edge.
  const told: Told = { second: new Float32Array(count * PLACES), first: new Float32Array(count * PLACES), looked: new Float32Array(count) };
  const colours = new Float32Array(count * 6);
  const seesBoth = new Uint8Array(count);
  const own = new Float32Array(3);
  /** How far a point lies outside of a side, in steps. */
  const outside = ({ at }: Points, i: number, side: number) => {
    let far = 0;
    for (let k = 0; k < 3; k++) far += edges.facing[side + k] * (at[i * 3 + k] - edges.middle[side + k]);
    return far / step;
  };
  return {
    addPicture(shown, look) {
      for (let c = 0; c < count; c++) {
        if (!edges.near[c]) continue;
        seesBoth[c] = look(edges.sample[c * 2], colours, c * 6) && look(edges.sample[c * 2 + 1], colours, c * 6 + 3) ? 1 : 0;
      }
      for (let n = 0; n < shown.length; n++) {
        const i = shown[n];
        if (i % SAMPLE) continue;
        const c = cellOf[i];
        if (!edges.near[c] || !seesBoth[c]) continue;
        const place = Math.floor((outside(points, i, c * 9 + 3) - outside(points, i, c * 9) + FAR) * 2);
        if (place < 0 || place >= PLACES) continue;
        const good = look(i, own, 0);
        if (!good) continue;
        compare(own, colours, c * 6);
        told.looked[c] += good;
        told.second[c * PLACES + place] += good * share.sure * share.of;
        told.first[c * PLACES + place] += good * share.sure * (1 - share.of);
      }
    },
    facings(others) {
      const { at, sure } = placeEdges(cells, edges, told);
      const out = others.facing.slice();
      for (let i = 0; i < others.count; i++) {
        const c = find(others, i);
        if (c < 0 || !sure[c * 3]) continue;
        const a = c * 9;
        const [onA, onB] = [outside(others, i, a), outside(others, i, a + 3)];
        const second = part(onB - onA - at[c * 3]);
        let third = 0;
        if (sure[c * 3 + 1] && sure[c * 3 + 2]) {
          const onC = outside(others, i, a + 6);
          third = Math.min(sure[c * 3 + 1], sure[c * 3 + 2]) * part(Math.min(onC - onA - at[c * 3 + 1], onC - onB - at[c * 3 + 2]));
        }
        let long = 0;
        for (let k = 0; k < 3; k++) {
          const side = (1 - third) * ((1 - second) * edges.facing[a + k] + second * edges.facing[a + 3 + k]) + third * edges.facing[a + 6 + k];
          const v = (1 - sure[c * 3]) * out[i * 3 + k] + sure[c * 3] * side;
          out[i * 3 + k] = v;
          long += v * v;
        }
        long = Math.sqrt(long) || 1;
        for (let k = 0; k < 3; k++) out[i * 3 + k] /= long;
      }
      return out;
    },
  };
}

/** How much of the light changes from one side to the next this many steps beyond the edge between them. */
const part = (beyond: number) => Math.max(0, Math.min(1, 0.5 + beyond / SOFT));

/** How much a colour between those of two sides belongs to the second, from 0 to 1, and how sure that is. */
const share = { of: 0, sure: 0 };

function compare(colour: Float32Array, sides: Float32Array, j: number): void {
  const x = sides[j + 3] - sides[j];
  const y = sides[j + 4] - sides[j + 1];
  const z = sides[j + 5] - sides[j + 2];
  const r = colour[0] - sides[j];
  const g = colour[1] - sides[j + 1];
  const b = colour[2] - sides[j + 2];
  const apart = x * x + y * y + z * z;
  const same = (ALIKE * 255) ** 2;
  const of = Math.max(0, Math.min(1, (r * x + g * y + b * z) / (apart + 1e-6)));
  // Print, a glint or the ground lies beside the way from one colour to the other.
  const beside = (r - of * x) ** 2 + (g - of * y) ** 2 + (b - of * z) ** 2;
  share.of = of;
  share.sure = (apart / (apart + same)) ** 2 / (1 + (beside / (apart + same)) * 10);
}

/** The surface in small cells. */
interface Cells {
  count: number;
  /** How wide each is. */
  wide: number;
  /** The cell of every point. */
  cellOf: Int32Array;
  /** The mean place of a cell's points and the mean way they face. */
  middle: Float32Array;
  facing: Float32Array;
  /** The point nearest to the middle. */
  sample: Int32Array;
  /** Whether the surface is flat there and in the cells around. */
  even: Uint8Array;
  /** Calls back for the cells around one, with how far away that is, squared, in cells. */
  around(c: number, reach: number, each: (other: number, away: number) => void): void;
  /** The cell that some point lies in, or the nearest one when none of the points it was made from lies there. -1 when it is far from all. */
  find(points: Points, i: number): number;
}

function cellsOf({ count: n, at, facing: own }: Points, wide: number): Cells {
  const low = n ? [Infinity, Infinity, Infinity] : [0, 0, 0];
  const high = n ? [-Infinity, -Infinity, -Infinity] : [0, 0, 0];
  for (let i = 0; i < n * 3; i++) {
    if (at[i] < low[i % 3]) low[i % 3] = at[i];
    if (at[i] > high[i % 3]) high[i % 3] = at[i];
  }
  const [x0, y0, z0] = low.map((v) => v - wide * (REACH + 1));
  const [wideX, wideY, wideZ] = low.map((v, k) => Math.floor((high[k] - v) / wide) + 2 * REACH + 4);
  const numbers = new Int32Array(wideX * wideY * wideZ).fill(-1);
  const nameOf = (all: Float32Array, i: number) => (Math.floor((all[i * 3 + 2] - z0) / wide) * wideY + Math.floor((all[i * 3 + 1] - y0) / wide)) * wideX + Math.floor((all[i * 3] - x0) / wide);
  const cellOf = new Int32Array(n);
  const names: number[] = [];
  for (let i = 0; i < n; i++) {
    const name = nameOf(at, i);
    if (numbers[name] < 0) numbers[name] = names.push(name) - 1;
    cellOf[i] = numbers[name];
  }
  const count = names.length;
  const middle = new Float32Array(count * 3);
  const facing = new Float32Array(count * 3);
  const held = new Float32Array(count);
  for (let i = 0; i < n; i++) {
    const c = cellOf[i];
    held[c]++;
    for (let k = 0; k < 3; k++) {
      middle[c * 3 + k] += at[i * 3 + k];
      facing[c * 3 + k] += own[i * 3 + k];
    }
  }
  for (let c = 0; c < count; c++) {
    const long = Math.hypot(facing[c * 3], facing[c * 3 + 1], facing[c * 3 + 2]) || 1;
    for (let k = 0; k < 3; k++) {
      middle[c * 3 + k] /= held[c];
      facing[c * 3 + k] /= long;
    }
  }
  const sample = new Int32Array(count);
  const least = new Float32Array(count).fill(Infinity);
  for (let i = 0; i < n; i++) {
    const c = cellOf[i];
    const far = (at[i * 3] - middle[c * 3]) ** 2 + (at[i * 3 + 1] - middle[c * 3 + 1]) ** 2 + (at[i * 3 + 2] - middle[c * 3 + 2]) ** 2;
    if (far >= least[c]) continue;
    least[c] = far;
    sample[c] = i;
  }
  const steps = Array.from({ length: REACH + 1 }, (_, reach) => {
    const [by, away]: number[][] = [[], []];
    for (let z = -reach; z <= reach; z++) {
      for (let y = -reach; y <= reach; y++) {
        for (let x = -reach; x <= reach; x++) {
          const far = x * x + y * y + z * z;
          // Those right beside it include the corners.
          if (reach > 1 && far > reach * reach) continue;
          by.push((z * wideY + y) * wideX + x);
          away.push(far);
        }
      }
    }
    return { by, away };
  });
  const around: Cells['around'] = (c, reach, each) => {
    const { by, away } = steps[reach];
    for (let s = 0; s < by.length; s++) {
      const other = numbers[names[c] + by[s]];
      if (other >= 0) each(other, away[s]);
    }
  };
  const even = new Uint8Array(count).fill(1);
  for (let c = 0; c < count; c++) around(c, 1, (other) => (facing[c * 3] * facing[other * 3] + facing[c * 3 + 1] * facing[other * 3 + 1] + facing[c * 3 + 2] * facing[other * 3 + 2] < EVEN ? (even[c] = 0) : 0));
  const find: Cells['find'] = ({ at }, i) => {
    const name = nameOf(at, i);
    if (numbers[name] >= 0) return numbers[name];
    let [best, least] = [-1, Infinity];
    for (const by of steps[1].by) {
      const c = numbers[name + by] ?? -1;
      if (c < 0) continue;
      const far = (at[i * 3] - middle[c * 3]) ** 2 + (at[i * 3 + 1] - middle[c * 3 + 1]) ** 2 + (at[i * 3 + 2] - middle[c * 3 + 2]) ** 2;
      if (far < least) [best, least] = [c, far];
    }
    return best;
  };
  return { count, wide, cellOf, middle, facing, sample, even, around, find };
}

/** The flat parts beside an edge, for every cell near one: two, or three in the corner of a box. */
interface Edges {
  /** 0 away from edges, and less than 1 where a side begins far away. */
  near: Float32Array;
  /** Where each of the three is and which way it faces, nine numbers a cell. All 0 for a third that is not there. */
  middle: Float32Array;
  facing: Float32Array;
  /** A point on each of the first two, to compare colours with. */
  sample: Int32Array;
}

function edgesIn({ count, wide, middle, facing, sample, even, around }: Cells): Edges {
  const edges: Edges = { near: new Float32Array(count), middle: new Float32Array(count * 9), facing: new Float32Array(count * 9), sample: new Int32Array(count * 2) };
  /** Whether one cell lies outside of the side that the other is on. */
  const inFront = (one: number, other: number) => {
    let far = 0;
    for (let k = 0; k < 3; k++) far += facing[other * 3 + k] * (middle[one * 3 + k] - middle[other * 3 + k]);
    return far > 0;
  };
  const flat: number[] = [];
  const far: number[] = [];
  for (let c = 0; c < count; c++) {
    let bent = false;
    around(c, 1, (other) => (bent ||= !even[other]));
    if (!bent) continue;
    flat.length = far.length = 0;
    around(c, REACH, (other) => {
      if (!even[other]) return;
      flat.push(other);
      far.push((middle[other * 3] - middle[c * 3]) ** 2 + (middle[other * 3 + 1] - middle[c * 3 + 1]) ** 2 + (middle[other * 3 + 2] - middle[c * 3 + 2]) ** 2);
    });
    // The nearest one, and then the nearest that faces another way than those before.
    const sides: number[] = [];
    while (sides.length < 3) {
      let next = -1;
      for (let n = 0; n < flat.length; n++) if ((next < 0 || far[n] < far[next]) && !sides.some((side) => sameSide(facing, flat[n] * 3, facing, flat[side] * 3))) next = n;
      if (next < 0) break;
      // In a corner that goes inwards the sides lie the other way about, and shade each other.
      if (sides.some((side) => inFront(flat[side], flat[next]) || inFront(flat[next], flat[side]))) break;
      sides.push(next);
    }
    if (sides.length < 2) continue;
    sides.forEach((side, which) => {
      const to = c * 9 + which * 3;
      // From all of that side, leaning on the closest, so that it changes gently along the edge.
      let total = 0;
      for (let n = 0; n < flat.length; n++) {
        if (!sameSide(facing, flat[n] * 3, facing, flat[side] * 3)) continue;
        const w = (far[side] / far[n]) ** 2;
        total += w;
        for (let k = 0; k < 3; k++) {
          edges.middle[to + k] += w * middle[flat[n] * 3 + k];
          edges.facing[to + k] += w * facing[flat[n] * 3 + k];
        }
      }
      const long = Math.hypot(edges.facing[to], edges.facing[to + 1], edges.facing[to + 2]) || 1;
      for (let k = 0; k < 3; k++) {
        edges.middle[to + k] /= total;
        edges.facing[to + k] /= long;
      }
      if (which < 2) edges.sample[c * 2 + which] = sample[flat[side]];
    });
    edges.near[c] = Math.max(0, Math.min(1, (REACH - Math.sqrt(far[sides[1]]) / wide) / (REACH * (1 - FADES))));
  }
  return edges;
}

const sameSide = (a: Float32Array, i: number, b: Float32Array, j: number) => a[i] * b[j] + a[i + 1] * b[j + 1] + a[i + 2] * b[j + 2] > SAME_SIDE;

/** What the colours of every cell say, by how far beyond the edge between its first two sides: how much is of the second side, how much of the first, and how much was looked at. */
interface Told {
  second: Float32Array;
  first: Float32Array;
  looked: Float32Array;
}

/**
 * Where the colours change from one side to the other, in steps beyond where the surface has its edge, and how sure
 * that is: for every cell from its first side to the second, from the first to the third, and from the second to the third.
 */
function placeEdges({ count, around }: Cells, { near, facing }: Edges, { first, second, looked }: Told): { at: Float32Array; sure: Float32Array } {
  const at = new Float32Array(count * 3);
  const sure = new Float32Array(count * 3);
  const before = new Float32Array(PLACES);
  const after = new Float32Array(PLACES);
  const place = (c: number, from: number, to: number, out: number) => {
    before.fill(0);
    after.fill(0);
    let all = 0;
    around(c, ALONG, (other, away) => {
      if (!looked[other]) return;
      const same = sameSide(facing, from, facing, other * 9) && sameSide(facing, to, facing, other * 9 + 3);
      if (!same && !(sameSide(facing, from, facing, other * 9 + 3) && sameSide(facing, to, facing, other * 9))) return;
      const w = 1 - away / (ALONG + 1) ** 2;
      all += w * looked[other];
      // The other way about, what is beyond the edge is before it.
      const [near, far] = same ? [first, second] : [second, first];
      for (let p = 0; p < PLACES; p++) {
        const q = other * PLACES + (same ? p : PLACES - 1 - p);
        before[p] += w * near[q];
        after[p] += w * far[q];
      }
    });
    if (!all) return;
    // What lies on the wrong side, if the edge came before every place.
    let wrong = 0;
    let said = 0;
    for (let p = 0; p < PLACES; p++) {
      wrong += before[p];
      said += before[p] + after[p];
    }
    let [least, best] = [wrong, 0];
    for (let p = 0; p < PLACES; p++) {
      wrong += after[p] - before[p];
      if (wrong < least) [least, best] = [wrong, p + 1];
    }
    at[out] = best / 2 - FAR;
    const clean = (said - 2 * least) / all;
    sure[out] = near[c] * Math.max(0, Math.min(1, (clean - VAGUE) / (CLEAR - VAGUE)));
  };
  for (let c = 0; c < count; c++) {
    if (!near[c]) continue;
    const side = c * 9;
    place(c, side, side + 3, c * 3);
    if (!facing[side + 6] && !facing[side + 7] && !facing[side + 8]) continue;
    place(c, side, side + 6, c * 3 + 1);
    place(c, side + 3, side + 6, c * 3 + 2);
  }
  return { at, sure };
}
