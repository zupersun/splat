// Outlines cannot tell the front of a box from its back, or how a can is
// turned. So once positions are lined up, every other way with about the same
// outlines is tried here, and what is on the surface decides. When that says
// too little, it is better to know than to guess.

import { judge, mirrors, type Middle, type Side, type Verdict } from './fit';
import type { Paint } from '../paint/paint';
import type { Axis } from './spin';
import type { Points } from '../surface/surface';
import { add, chain, cross, degreesApart, dot, multiply, normalize, scale, STILL, subtract, transpose, turn, turnAround, undo, type Mat3, type Motion, type Vec3 } from '../vec';

/** What clashing colours and matching patterns are worth, against misfits in thousandths of a reach. As in join.ts. */
const CLASHING = 100;
const ALIKE = 60;
const costOf = ({ shape, clash, alike }: Verdict) => shape * 1000 + clash * CLASHING - alike * ALIKE;
/**
 * The best side to lie on must be ahead by this much, added up over all pairs of
 * positions. In 21 test scans the right one was ahead by 36 and more, and by 17
 * on the first real cube. A wire basket looks the same after half a turn, and
 * its wrong side was 10 ahead.
 */
const AHEAD = 13;
/**
 * A way that is behind is no doubt either when this much more of it surely
 * shows another colour. On a cube filmed from high up, the wrong way was only 11
 * behind, but 37% of it clashed against 9%. A basket's clashed no more than the
 * right one. This never chooses a way: shine alone would turn a pale box round.
 */
const SURELY_WORSE = 0.15;
/** Share of the points that may have a pattern on something plain. */
const PLAIN = 0.05;
/** The best turn of a round thing must be ahead by this part of what an average turn is behind. The right one was by 0.14 and more. */
const CLEARLY = 0.05;

export interface Choice {
  /** The best way there is, or null when that is the way it was. */
  better: Motion[] | null;
  /** Bunches that fit about as well in another way. */
  unsure: number[];
}

/** The painted surface of one position. */
export interface Skin {
  points: Points;
  paint: Paint;
}

/** Whether the outlines allow this. */
type Possible = (motions: Motion[]) => boolean;

interface Given {
  motions: Motion[];
  /** Positions with the same number were put together by their print, which is a better proof than all this. They stay together. */
  bunches: number[];
  middle: Middle;
}

/** Degrees around the axis that no edge or handle of anything repeats itself after. */
const ONCE = 40;
const AGAIN = 110;
/** Turns after which the outlines show where the axis really is. The second is larger and so more exact. */
const LITTLE = 20;
const MORE = 60;
/** Pulled back by more than this share of the turn, it is not round. */
const PULLED = 0.5;

/**
 * The exact axis of something round, or null when its outlines say how it is
 * turned. The axis comes from tiny movements, so after half a turn around it a
 * can stood beside itself and did not seem round. That is why the thing is
 * first turned a little, and `settle` lets the outlines pull it into place:
 * the way it went then is around the real axis. Whether the outlines allow the
 * turns is only asked with that one: a real can was refused for being beside
 * itself after 20 degrees around the first.
 */
export function roundAxis({ motions, bunches }: Pick<Given, 'motions' | 'bunches'>, axis: Axis, possible: Possible, settle: (motions: Motion[]) => Motion[]): Axis | null {
  const other = bunches.findIndex((bunch) => bunch !== bunches[0]);
  if (other < 0) return null;
  const spun = (around: Axis, degrees: number) => motions.map((motion, i) => (bunches[i] === bunches[0] ? motion : chain(turnedAbout(around, degrees), motion)));
  let exact = axis;
  for (const degrees of [LITTLE, MORE]) {
    const went = chain(settle(spun(exact, degrees))[other], undo(motions[other]));
    if (degreesApart(went.R, STILL.R) < PULLED * degrees) return null;
    exact = axisOf(went, axis.through);
  }
  return [ONCE, AGAIN].every((degrees) => possible(spun(exact, degrees))) ? exact : null;
}

/** The axis that a movement turns around, with the place on it that is closest to `near`. */
function axisOf({ R, t }: Motion, near: Vec3): Axis {
  const way = normalize([R[7] - R[5], R[2] - R[6], R[3] - R[1]]);
  const half = (degreesApart(R, STILL.R) * Math.PI) / 360;
  const went = subtract(add(turn(R, near), t), near);
  const across = subtract(went, scale(way, dot(went, way)));
  return { way, through: add(near, scale(add(across, scale(cross(way, across), 1 / Math.tan(half))), 0.5)) };
}

/**
 * Turns every bunch around the axis, and compares only what is printed on it.
 * Null when the best turn makes the whole thing fit worse, as `misfit` tells.
 * The print then says nothing: a turn after which the two hardly show the same
 * places has little against it. An apple filmed from high up went 27 degrees
 * wrong that way, and its misfit from -24 to 0. Turns that were right lowered
 * it for each of four cans.
 */
export function tryTurns({ motions, bunches }: Pick<Given, 'motions' | 'bunches'>, skins: Skin[], axis: Axis, reach: number, misfit: (motions: Motion[]) => number): Choice | null {
  const list = [...new Set(bunches)];
  if (list.length < 2) return { better: null, unsure: [] };
  const labels = skins.map((skin, i) => unroll(skin, motions[i], axis, reach));
  /** For every two bunches, how well they match with each turn between them. */
  const matches = list.map((p, i) => list.map((q, k) => {
    const sum = new Float64Array(TURNS);
    if (k > i) labels.forEach((a, m) => { if (bunches[m] === p) labels.forEach((b, n) => { if (bunches[n] === q) addMatches(sum, a, b); }); });
    return sum;
  }));
  const total = (turns: number[]) => {
    let sum = 0;
    for (let p = 0; p < turns.length; p++) for (let q = p + 1; q < turns.length; q++) sum += matches[p][q][(turns[q] - turns[p] + TURNS) % TURNS];
    return sum;
  };
  /** The best turns with the one of bunch `fixed` as it is in `start`, by changing one of the others after another. */
  const settle = (start: number[], fixed: number) => {
    const turns = start.slice();
    let match = total(turns);
    for (let better = true; better; ) {
      better = false;
      for (let p = 1; p < turns.length; p++) {
        if (p === fixed) continue;
        let to = turns[p];
        for (let n = 0; n < TURNS; n++) {
          turns[p] = n;
          const now = total(turns);
          if (now > match + 1e-9) [match, to, better] = [now, n, true];
        }
        turns[p] = to;
      }
    }
    return { turns, match };
  };
  const still = list.map(() => 0);
  const found = [{ turns: still, match: total(still) }];
  for (let p = 1; p < list.length; p++) {
    for (let n = 0; n < TURNS; n++) for (const all of [false, true]) found.push(settle(list.map((_, i) => (i === p || (all && i) ? n : 0)), p));
  }
  const best = found.reduce((most, one) => (one.match > most.match ? one : most));
  const average = matches.reduce((sum, row) => row.reduce((s, match) => s + match.reduce((t, v) => t + v, 0) / TURNS, sum), 0);
  const isSame = (a: number, b: number) => Math.min((a - b + TURNS) % TURNS, (b - a + TURNS) % TURNS) <= SAME;
  // On something plain every turn is as good, and looks the same too.
  const unsure = new Set<number>();
  for (const { turns, match } of found) {
    if (best.match - match < CLEARLY * (best.match - average)) turns.forEach((n, p) => { if (!isSame(n, best.turns[p])) unsure.add(list[p]); });
  }
  if (unsure.size || best.turns.every((n) => Math.min(n, TURNS - n) < WORTH_IT)) return { better: null, unsure: [...unsure] };
  const better = motions.map((motion, i) => chain(turnedAbout(axis, (best.turns[list.indexOf(bunches[i])] * 360) / TURNS), motion));
  return misfit(better) < misfit(motions) ? { better, unsure: [] } : null;
}

/** Lays every bunch on any other side of a box. */
export function trySides({ motions, bunches, middle }: Given, sides: Side[], possible: Possible): Choice {
  const list = [...new Set(bunches)];
  // Something plain looks the same either way, and so does a mirror, so there is nothing to doubt.
  const plain = sides.every(isPlain) || mirrors(sides);
  let now = motions;
  const unsure = new Set<number>();
  for (const bunch of list.slice(1)) {
    const own = bunches.indexOf(bunch);
    const cost = (all: Motion[]) => against(sides, all, bunches, bunch);
    const faces = facesOf(sides[own], motions[own].R);
    const before = cost(now);
    // Something without faces, such as a basket, may still look the same from its other side.
    const spins = [...BOX_TURNS.map((way) => multiply(transpose(faces), multiply(way, faces))), ...[1, 2, 3].map((quarters) => turnAround(middle.up, (quarters * Math.PI) / 2))];
    const others = spins.map((R) => {
      const spin = about(middle.centre, R);
      const moved = now.map((motion, i) => (bunches[i] === bunch ? chain(spin, motion) : motion));
      return { moved, ...cost(moved) };
    }).filter((other) => isDoubt(before, other)).sort((a, b) => a.cost - b.cost);
    const rival = others.find(({ moved }) => possible(moved));
    if (rival && rival.cost < before.cost - AHEAD) now = rival.moved;
    else if (rival && !plain) unsure.add(bunch);
  }
  return now !== motions ? { better: now, unsure: [] } : { better: null, unsure: [...unsure] };
}

/** Lays something end for end round each axis of the box that it fits in, turned by R already. */
export function halfTurns(side: Pick<Side, 'count' | 'facing'>, R: Mat3): Mat3[] {
  const faces = facesOf(side, R);
  return [[1, -1, -1], [-1, 1, -1], [-1, -1, 1]].map(([x, y, z]) => multiply(transpose(faces), multiply([x, 0, 0, 0, y, 0, 0, 0, z], faces)));
}

/** Whether next to no point has a pattern around it. */
function isPlain({ count, pattern }: Side): boolean {
  const each = pattern.length / count;
  let some = 0;
  for (let i = 0; i < count; i++) if (pattern.subarray(i * each, (i + 1) * each).some((v) => v)) some++;
  return some < PLAIN * count;
}

/** What one way costs, and the share of what two positions both show that surely has other colours. */
interface Against {
  cost: number;
  sure: number;
}

/** Whether a way fits too well next to the one there is now to be left aside. */
export const isDoubt = (now: Against, other: Against): boolean => other.cost < now.cost || (other.cost < now.cost + AHEAD && other.sure < now.sure + SURELY_WORSE);

/** How one bunch goes together with all others. */
function against(sides: Side[], motions: Motion[], bunches: number[], bunch: number): Against {
  let [cost, sure, shown] = [0, 0, 0];
  sides.forEach((a, i) => {
    if (bunches[i] === bunch) return;
    sides.forEach((b, k) => {
      if (bunches[k] !== bunch) return;
      const verdict = judge(a, b, chain(undo(motions[i]), motions[k]));
      cost += costOf(verdict);
      sure += verdict.surelyClash * verdict.shown;
      shown += verdict.shown;
    });
  });
  return { cost, sure: shown ? sure / shown : 0 };
}

/** What is left of a label is where it differs from what is beside it, so that neither the colour of a ring nor the light in the room counts. */
interface Label {
  /** Three numbers per square, row after row. */
  print: Float32Array;
  /** Points in each square. */
  seen: Uint16Array;
}
/** Squares around the axis, and along it over both reaches. A turn is one square. */
const TURNS = 120;
const ROWS = 32;
/** Turns that are still the same way, only less exact. */
const SAME = 4;
/** Turns that are worth making. Fewer is left to spin.ts, which is more exact. */
const WORTH_IT = 2;
/** Squares to each side that a square is compared with, 30 degrees. */
const BESIDES = 10;
/** Surfaces that face along the axis, as a cosine, are lids and not labels. */
const LID = 0.5;
/** Keeps black from being endlessly darker than nearly black. */
const DARK = 0.03;

/** Cuts the skin open along the axis and lays it flat. */
function unroll({ points, paint }: Skin, { R, t }: Motion, { way, through }: Axis, reach: number): Label {
  const zero = normalize(cross(way, Math.abs(way[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0]));
  const quarter = cross(way, zero);
  const colour = new Float32Array(TURNS * ROWS * 3);
  const count = new Uint16Array(TURNS * ROWS);
  for (let i = 0; i < points.count; i++) {
    if (!paint.filmed[i]) continue;
    const at = i * 3;
    if (Math.abs(dot(turn(R, [points.facing[at], points.facing[at + 1], points.facing[at + 2]]), way)) > LID) continue;
    const from = subtract(add(turn(R, [points.at[at], points.at[at + 1], points.at[at + 2]]), t), through);
    const row = Math.floor(((dot(from, way) / reach + 1) / 2) * ROWS);
    if (row < 0 || row >= ROWS) continue;
    const round = Math.floor((Math.atan2(dot(from, quarter), dot(from, zero)) / (2 * Math.PI) + 1) * TURNS) % TURNS;
    const square = row * TURNS + round;
    count[square]++;
    for (let c = 0; c < 3; c++) colour[square * 3 + c] += Math.log(DARK + paint.colour[at + c]);
  }
  const print = new Float32Array(colour.length);
  for (let square = 0; square < count.length; square++) {
    if (!count[square]) continue;
    const row = Math.floor(square / TURNS) * TURNS;
    for (let c = 0; c < 3; c++) {
      let [sum, near] = [0, 0];
      for (let d = -BESIDES; d <= BESIDES; d++) {
        const other = row + ((square - row + d + TURNS) % TURNS);
        if (count[other]) [sum, near] = [sum + colour[other * 3 + c] / count[other], near + 1];
      }
      print[square * 3 + c] = Math.max(-1, Math.min(1, colour[square * 3 + c] / count[square] - sum / near));
    }
  }
  return { print, seen: count };
}

/** Adds how well b matches a when b is turned by each number of squares. The same print adds, a different one takes away, and nothing on nothing does neither. */
function addMatches(to: Float64Array, a: Label, b: Label): void {
  for (let n = 0; n < TURNS; n++) {
    let sum = 0;
    for (let row = 0; row < ROWS; row++) {
      for (let round = 0; round < TURNS; round++) {
        const p = row * TURNS + ((round + n) % TURNS);
        const q = row * TURNS + round;
        if (!a.seen[p] || !b.seen[q]) continue;
        for (let c = 0; c < 3; c++) {
          const u = a.print[p * 3 + c];
          const v = b.print[q * 3 + c];
          sum += u * u + v * v - 2 * (u - v) * (u - v);
        }
      }
    }
    to[n] += sum;
  }
}

export const about = (centre: Vec3, R: Mat3): Motion => ({ R, t: subtract(centre, turn(R, centre)) });
const turnedAbout = ({ way, through }: Axis, degrees: number) => about(through, turnAround(way, (degrees * Math.PI) / 180));

/** All turns that take a cube to itself, but for none at all. */
const BOX_TURNS: Mat3[] = [[0, 1, 2], [1, 2, 0], [2, 0, 1], [0, 2, 1], [2, 1, 0], [1, 0, 2]]
  .flatMap((order) => Array.from({ length: 8 }, (_, signs) => order.flatMap((axis, row) => [0, 1, 2].map((k) => (k === axis ? ((signs >> row) & 1 ? -1 : 1) : 0)))))
  .filter((R) => dot(cross([R[0], R[1], R[2]], [R[3], R[4], R[5]]), [R[6], R[7], R[8]]) > 0 && R[0] + R[4] + R[8] < 3);

/** Directions this close together, as a cosine, belong to one face. */
const FACE = 0.97;
/** And this far apart to one beside it. */
const BESIDE = 0.3;

/** The ways the faces of a box point, as rows, once moved by `R`. Of anything else, two ways that much of it faces, and the one square to both. */
function facesOf({ count, facing }: Pick<Side, 'count' | 'facing'>, R: Mat3): Mat3 {
  const all = Array.from({ length: count }, (_, i) => turn(R, [facing[i * 3], facing[i * 3 + 1], facing[i * 3 + 2]]));
  const most = (among: Vec3[]): Vec3 => {
    let best: Vec3[] = [];
    for (const way of among) {
      const near = all.flatMap((other) => (Math.abs(dot(way, other)) > FACE ? [scale(other, Math.sign(dot(way, other)))] : []));
      if (near.length > best.length) best = near;
    }
    if (!best.length) return normalize(among[0]);
    return normalize(best.reduce<Vec3>((sum, v) => [sum[0] + v[0], sum[1] + v[1], sum[2] + v[2]], [0, 0, 0]));
  };
  const first = most(all);
  const beside = all.filter((way) => Math.abs(dot(way, first)) < BESIDE);
  const rough = most(beside.length ? beside : [cross(first, Math.abs(first[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0])]);
  const second = normalize(subtract(rough, scale(first, dot(rough, first))));
  return [...first, ...second, ...cross(first, second)];
}
