// What to do when the camera solver placed too few pictures. It builds on two
// pictures that it starts from. In a scan that hangs together by a few pictures,
// that choice and its random numbers decide how many of the others find their
// place: from 8 to 23 of 31 in one film, with the same lens. Splat.js takes such
// a scan for one with an unusual lens instead, and tries six.

/** Two pictures, and how many points they share. */
interface Shared {
  i: number;
  j: number;
  c: number;
}
/** As many as Splat.js tries at once. */
const AT_ONCE = 40;

/**
 * The pairs of pictures to try as a start. Splat.js tries only the 40 that share
 * the most, and starts from those between which the phone moved. Whoever holds
 * it still for a few seconds leaves so many pictures of the same view that all
 * 40 are of those, and a good scan fails. So when none was of use, the others
 * get their turn. `found` holds what was of use so far.
 */
export function* pairsToStart(shortlist: Shared[], all: Shared[], found: ArrayLike<unknown>): Generator<Shared> {
  yield* shortlist;
  if (found.length) return;
  const reach = ({ i, j, c }: Shared) => c * (1 + Math.abs(j - i));
  const others = all.filter((pair) => !shortlist.includes(pair)).sort((a, b) => reach(b) - reach(a));
  for (let from = 0; from < others.length && !found.length; from += AT_ONCE) yield* others.slice(from, from + AT_ONCE);
}

/** What Splat.js found out, as far as this needs it. */
export interface Outcome {
  /** One for every picture that was placed. */
  cams: ArrayLike<unknown>;
  points: ArrayLike<unknown>;
  medErr: number;
}

/**
 * Lens as a share of the picture's longer side, and which of the most promising pairs to start from. The lenses are
 * those that phones film with: some crop the picture to steady it, which makes it longer. The last one is for
 * whoever has zoomed in.
 */
export const TRIES = [
  { lens: 0.96, start: 0 },
  { lens: 0.88, start: 1 },
  { lens: 0.8, start: 2 },
  { lens: 0.69, start: 1 },
  { lens: 1.25, start: 0 },
];
/** This share of the pictures is enough. Splat.js asks the same of the first solve. */
const ENOUGH = 0.6;
/**
 * Some films hang together so little that no start places more than about half. Every scan is searched twice, by the room
 * and then with the object. So the second time, as many as the first time are enough, from this share on. In 16 rounds
 * of one such film the five starts never placed more than the first time, and took 2 of 11 seconds. With fewer than this
 * share, the first search may just have gone badly.
 */
const ENOUGH_AGAIN = 0.5;

/** `run` solves the scan, quickly or thoroughly. `first` is what there is already, and `before` how many pictures an earlier search placed. Gives whichever placed the most. */
export async function startAgain<T extends Outcome>(
  run: (lens: number, start: number, thorough: boolean) => Promise<T | null>,
  first: T | null,
  pictures: number,
  before = Infinity,
  log: (line: string) => void = () => {},
): Promise<T | null> {
  const placed = (found: T | null) => found?.cams.length ?? 0;
  const enough = Math.min(pictures * ENOUGH, Math.max(pictures * ENOUGH_AGAIN, before));
  if (placed(first) >= enough) return first;
  let best: { found: T; lens: number; start: number } | undefined;
  for (const { lens, start } of TRIES) {
    const found = await run(lens, start, false);
    log(`  started again from pair ${start} with a lens of ${lens}: ${placed(found)} of ${pictures}`);
    if (!found) continue;
    const more = placed(found) - placed(best?.found ?? null);
    if (more > 0 || (more === 0 && found.medErr < best!.found.medErr)) best = { found, lens, start };
    if (placed(best!.found) >= enough) break;
  }
  if (!best || placed(best.found) <= placed(first)) return first;
  const final = await run(best.lens, best.start, true);
  return placed(final) > placed(first) ? final : first;
}
