// The solver adds one picture after the other, by places in the room that two
// of the earlier ones show. Where the phone moved fast, only one of them may
// show what comes next. Then every picture beyond that is left out, though they
// fit each other well and many matches hold them to the rest. So they are
// solved by themselves, and moved as a whole to where the matches and the
// outlines want them, as in hinge.ts.

import type { SolvedScan } from '../cameras/cameras';
import type { PictureFeatures } from '../cameras/features';
import { countOf, FEWEST, fitOf, longest, roomIn, seenBy, swing, withoutHinges, type Find, type Lying } from './hinge';
import type { Pair } from '../cameras/mend';
import { SMALLEST, type Sight } from './positions';

/** Fewer pairs of pictures than this do not say how large the side is that had no place, and then almost any outlines fit. Of turned sides that were joined wrongly on purpose, 56 of 69 hung on one or two pairs. */
const PAIRS = 3;
/** This share of the matches with the others has to agree. */
const AGREE = 0.95;

/** Only what can be asked about pictures that have no camera yet. */
export interface LeftOut {
  /** Of all pictures. */
  features: (PictureFeatures | null)[];
  sure: Pair[];
  /** Finds the cameras of some pictures, at a size of their own. */
  solve(some: (PictureFeatures | null)[]): Promise<SolvedScan | null>;
  /** What the pictures show that such a solve has a camera for. */
  sightsOf(scan: SolvedScan): Sight[];
}

/** Gives back the same when nothing is won by it. */
export async function withLeftOut(lying: Lying, { features, sure, solve, sightsOf }: LeftOut, find: Find, log: (line: string) => void = () => {}): Promise<Lying> {
  const { solved, sights, groups } = lying;
  const has = new Set(solved.cameras.map(({ picture }) => picture));
  const stay = longest(groups);
  const isAcross = ({ a, b }: Pair) => has.has(a) !== has.has(b);
  const across = sure.filter(isAcross);
  if (stay.length < SMALLEST || across.length < PAIRS || countOf(across) < FEWEST || features.filter((f, i) => f && !has.has(i)).length < SMALLEST) return lying;
  const others = await solve(features.map((f, i) => (has.has(i) ? null : f)));
  if (!others) return lying;
  const more = sightsOf(others);
  if (more.length < SMALLEST) return lying;
  const all = [...sights, ...more].sort((a, b) => a.picture - b.picture);
  const both = { ...solved, cameras: [...solved.cameras, ...others.cameras].sort((a, b) => a.picture - b.picture) };
  const stays = new Set(stay.map((n) => sights[n].picture));
  const go = all.flatMap(({ picture }, n) => (has.has(picture) ? [] : [n]));
  const swung = swing(both, all, [all.flatMap(({ picture }, n) => (stays.has(picture) ? [n] : [])), go], roomIn(both, sure, features));
  if (!swung) return lying;
  const next = withoutHinges(seenBy(swung, all, find), sure, features, find, log);
  const grown = longest(next.groups).filter((n) => !has.has(next.sights[n].picture));
  if (longest(next.groups).length <= stay.length || grown.length < SMALLEST) return lying;
  const held = roomIn(next.solved, sure, features).held.filter(isAcross);
  if (held.length < PAIRS || fitOf(held) < AGREE * countOf(held)) return lying;
  log(`${more.map(({ picture }) => picture).join(', ')} had no place, and got one together, as ${fitOf(held)} of ${countOf(held)} matches in ${held.length} pairs agree`);
  return next;
}
