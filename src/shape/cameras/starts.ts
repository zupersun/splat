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

/** A place in the room, and the pictures it was seen in. The solver adds to them, and `n0` says how many there were before. */
interface Track {
  obs: { img: number }[];
  n0?: number;
}
/** Splat.js looks for the camera of a picture as soon as it shows so many known places. */
const LEAST = 8;
/** With so many it is hardly ever wrong. In a glass jar's film, whose two parts share fewer, about every second search from one part got no further than that part. */
const FIRM = 30;

/** The pictures that can be added to these one after the other, each by `least` places that two of those before it show. */
function reachedFrom(tracks: Track[], pictures: number, from: number[], least: number): Set<number> {
  const shownIn = Array.from({ length: pictures }, (): number[] => []);
  const before = tracks.map(({ obs, n0 }) => (n0 === undefined ? obs : obs.slice(0, n0)));
  before.forEach((obs, k) => obs.forEach(({ img }) => shownIn[img].push(k)));
  const seen = new Uint16Array(tracks.length);
  const known = new Uint32Array(pictures);
  const reached = new Set<number>();
  const next = [...from];
  while (next.length) {
    const picture = next.pop()!;
    if (reached.has(picture)) continue;
    reached.add(picture);
    for (const k of shownIn[picture]) if (++seen[k] === 2) for (const { img } of before[k]) if (++known[img] === least) next.push(img);
  }
  return reached;
}

/** So many pictures can get a place at most, whatever the start: those that hang together with the ones that were placed, or all others if they are more. */
export function mostThatFit(tracks: Track[], pictures: number, placed: number[]): number {
  const { size } = reachedFrom(tracks, pictures, placed, LEAST);
  return Math.max(size, pictures - size);
}

/**
 * The pairs to start from in their order, the best first. Where the scan hangs together by few places the solver often
 * gets no further than those, so the largest part comes first, and the next start is in another one.
 */
export function inTurn<T extends { p: { i: number; j: number }; score: number }>(starts: T[], tracks: Track[], pictures: number): T[] {
  const parts: { reached: Set<number>; starts: T[] }[] = [];
  for (const start of [...starts].sort((a, b) => b.score - a.score)) {
    const { i, j } = start.p;
    let part = parts.find(({ reached }) => reached.has(i) && reached.has(j));
    if (!part) parts.push((part = { reached: reachedFrom(tracks, pictures, [i, j], FIRM), starts: [] }));
    part.starts.push(start);
  }
  parts.sort((a, b) => b.reached.size - a.reached.size);
  const most = Math.max(0, ...parts.map((part) => part.starts.length));
  return Array.from({ length: most }, (_, k) => parts.flatMap((part) => part.starts.slice(k, k + 1))).flat();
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
/** So is this share of the pictures that could get a place at all. */
const NEARLY_ALL = 0.9;

/** `run` solves the scan, quickly or thoroughly. `first` is what there is already, `before` how many pictures an earlier search placed, and `most` how many can be placed at all. Gives whichever placed the most. */
export async function startAgain<T extends Outcome>(
  run: (lens: number, start: number, thorough: boolean) => Promise<T | null>,
  first: T | null,
  pictures: number,
  before = Infinity,
  most = pictures,
  log: (line: string) => void = () => {},
): Promise<T | null> {
  const placed = (found: T | null) => found?.cams.length ?? 0;
  const enough = Math.min(pictures * ENOUGH, Math.max(pictures * ENOUGH_AGAIN, before), most * NEARLY_ALL);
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
