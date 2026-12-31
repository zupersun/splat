// Pictures of a moment are laid on the object by what is known of it. When it was
// turned several times, each moment may show the same new side. Laid all at once,
// none of them knows what the others showed. A cube that was tipped over and then
// turned got its green side right the first time, and red on top of it the second:
// for all that anybody knew, that side could still have any colour. So the surest
// moment comes first, and the others have to go with what it showed.

import type { DepthMap } from '../surface/depth';
import { carve, type Grid } from '../grid';
import { paint, type Paint } from '../paint/paint';
import type { Place } from '../place';
import type { Shot, View } from '../shot';
import type { Laid } from './strays';
import { joinDepths, pointsOn, type Points } from '../surface/surface';

export interface Turns<K, M, U> {
  /** Lays every picture of these moments over what is known. Null for those that fit nowhere for sure. */
  lay(known: K, moments: M[]): Promise<(Laid | null)[][]>;
  /** Whether a moment still fits where it was laid, now that more is known. Null if not. Takes a fraction of the time. */
  check(known: K, moment: M, laid: (Laid | null)[]): Promise<(Laid | null)[] | null>;
  /** The groups of pictures to use of a moment, none if it does not help. */
  use(moment: M, laid: (Laid | null)[]): U[];
  /** The part of a moment that was not laid, because the object was turned within it. It gets another chance once more is known. */
  rest?(moment: M, laid: (Laid | null)[]): M | null;
  /** What is known with those as well. */
  learn(known: K, used: U[]): K;
}

/** Times that everything is laid. Again only for what was not used, with all that was learned. */
const ROUNDS = 2;

/** Everything that is used, the surest first. */
export async function layInTurn<K, M, U>(known: K, moments: M[], { lay, check, use, rest, learn }: Turns<K, M, U>): Promise<U[]> {
  const out: U[] = [];
  for (let round = 0; round < ROUNDS && moments.length; round++) {
    const all = (await lay(known, moments)).map((laid, i) => ({ moment: moments[i], laid, lead: Math.max(-Infinity, ...laid.map((way) => way?.lead ?? -Infinity)) }));
    /** What to ask about again of each moment. */
    const again = new Map(all.map(({ moment, laid, lead }) => [moment, lead === -Infinity ? moment : (rest?.(moment, laid) ?? null)]));
    let hasLearned = false;
    for (const { moment, laid } of all.filter(({ lead }) => lead > -Infinity).sort((a, b) => b.lead - a.lead)) {
      const still = hasLearned ? await check(known, moment, laid) : laid;
      const used = still ? use(moment, still) : [];
      if (!still) again.set(moment, moment);
      if (!used.length) continue;
      out.push(...used);
      known = learn(known, used);
      hasLearned = true;
    }
    if (!hasLearned) break;
    moments = moments.flatMap((moment) => { const left = again.get(moment); return left ? [left] : []; }); // A moment may itself be a list.
  }
  return out;
}

/**
 * What the object looks like, roughly. Made from depths that may come from only some of the pictures. The outlines of
 * all count: a side that nobody had filmed bulges out until one shows where it ends.
 */
export function skinOf(shots: Shot[], views: View[], maps: DepthMap[], place: Place, detail: number): { points: Points; paint: Paint } {
  return skinIn({ grid: carve(shots, place, detail), place, views, maps });
}

/** What it takes to see the object roughly: where the outlines allow it, and what the pictures show. Plain data, so that a worker can do it. */
export interface Seen {
  grid: Grid;
  place: Place;
  views: View[];
  maps: DepthMap[];
}

export function skinIn({ grid, place, views, maps }: Seen): { points: Points; paint: Paint } {
  const points = pointsOn(joinDepths(maps, place, grid, false), 1);
  const { colour, filmed } = paint(points, views, grid.cell);
  return { points, paint: { colour, filmed } };
}
