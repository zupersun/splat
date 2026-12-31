// Which pairs of pictures to believe. Two pictures that share little are left
// out, because a few matches may agree by luck. In a room with little to see
// that can cut a scan in two where the phone moved fast: of a glass jar on a
// bare table, every pair across such a gap had just under 25 matches that agree,
// though eight in ten of them did. So where nothing better holds two parts of a
// scan together, such pairs count as well.

/** A pair, and how many of its matches one motion of the camera explains. */
export interface Link {
  a: number;
  b: number;
  agreeing: number;
  matches: number;
}

/** So many that agree, and this share of the matches, are never luck. As in Splat.js. */
const SURE = { agreeing: 25, share: 0.4 };
/** Between the parts of a scan. In five scans, a pair with 12 to 24 matches had either more than half of them agree, or fewer than 12. */
const LIKELY = { agreeing: 12, share: 0.5 };
/** Pictures with so many that agree surely hang together. */
const FIRM = 40;
/** Many weak pairs hold two parts of a scan together as well, with so many that agree in all of them. Across the gap in a film of a glass jar it was 141 at most, and 412 or more in three others whose parts fitted. */
const FIRM_IN_ALL = 250;

export const FEWEST_LIKELY = LIKELY.agreeing;

const passes = ({ agreeing, matches }: Link, least: typeof SURE) => agreeing >= least.agreeing && agreeing >= matches * least.share;
export const isSure = (link: Link) => passes(link, SURE);
export const isLikely = (link: Link) => passes(link, LIKELY);

/** Tells of two pictures whether sure pairs hold them together, one by way of the other. */
export function heldBy(links: Link[]): (a: number, b: number) => boolean {
  const next = new Map<number, number>();
  const last = (i: number): number => {
    let end = i;
    while (next.has(end)) end = next.get(end)!;
    return end;
  };
  for (const link of links) {
    if (link.agreeing < FIRM || !isSure(link)) continue;
    const [from, to] = [last(link.a), last(link.b)];
    if (from !== to) next.set(from, to);
  }
  return (a, b) => last(a) === last(b);
}

/** For each pair the matches that agree, or null for one that is not to be believed. `check` finds those that agree, and is asked about pairs with few matches only where that matters. With `onlySure` parts that nothing better holds together stay apart. */
export async function believable<P extends { a: number; b: number; x1: ArrayLike<number> }>(pairs: P[], check: (pairs: P[]) => Promise<(Int32Array | null)[]>, fewest: number, onlySure = false): Promise<(Int32Array | null)[]> {
  const found = new Map<P, Int32Array | null>();
  const ask = async (some: P[]) => (some.length ? (await check(some)).forEach((agreeing, k) => found.set(some[k], agreeing)) : undefined);
  const linkOf = (pair: P): Link => ({ a: pair.a, b: pair.b, agreeing: found.get(pair)?.length ?? 0, matches: pair.x1.length / 2 });
  const many = pairs.filter(({ x1 }) => x1.length / 2 >= fewest);
  await ask(many);
  const held = onlySure ? () => true : heldBy(many.map(linkOf));
  await ask(pairs.filter((pair) => !found.has(pair) && pair.x1.length / 2 >= FEWEST_LIKELY && !held(pair.a, pair.b)));
  return pairs.map((pair) => {
    const link = linkOf(pair);
    return isSure(link) || (isLikely(link) && !held(pair.a, pair.b)) ? found.get(pair)! : null;
  });
}

/** What surely hangs together, each part with its pictures. */
export function partsOf(links: Link[]): number[][] {
  const held = heldBy(links);
  const parts: number[][] = [];
  for (const i of [...new Set(links.flatMap(({ a, b }) => [a, b]))].sort((a, b) => a - b)) {
    const part = parts.find(([first]) => held(first, i));
    if (part) part.push(i);
    else parts.push([i]);
  }
  const between = (one: number[], other: number[]) => links.reduce((sum, { a, b, agreeing }) => sum + ((one.includes(a) && other.includes(b)) || (one.includes(b) && other.includes(a)) ? agreeing : 0), 0);
  for (let i = 0; i < parts.length; i++) {
    const k = parts.findIndex((other, j) => j > i && between(parts[i], other) >= FIRM_IN_ALL);
    if (k < 0) continue;
    parts[i] = [...parts[i], ...parts.splice(k, 1)[0]].sort((a, b) => a - b);
    i = -1; // What it hangs together with now may hold others.
  }
  return parts;
}

/**
 * The pictures of a position that only weaker pairs hold to the largest part in it, counted with those
 * of its pictures that got no place. Their cameras were found among themselves, so they go together,
 * but all of them may be a little off. A single picture gets its place from all the others at once.
 */
export function looselyHeld(parts: number[][] | undefined, position: number[]): number[] {
  const there = (parts ?? []).map((all) => ({ all, used: position.filter((picture) => all.includes(picture)) })).filter(({ used }) => used.length > 1);
  const most = Math.max(...there.map(({ all }) => all.length));
  const largest = there.find(({ all }) => all.length === most);
  return there.flatMap((part) => (part === largest ? [] : part.used)).sort((a, b) => a - b);
}
