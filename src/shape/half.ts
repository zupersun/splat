// A phone takes about three pictures a second and reads fewer than two of them
// while it films, so half of a long scan had to be read afterwards. For an
// object that nobody moved, every second picture shows as much as all do. Where
// it was moved, leaving pictures out once cost a whole side (docs/discoveries.md,
// 15), so whatever is in doubt gets all of them.

/** Half of fewer than this would leave large steps between them. */
const LONG = 48;
/** The same for an object that was turned. Shorter ones rarely lay still for long enough. */
const LONG_TURNED = 64;
/** Share of them that may be of no use, and a blurred one here and there is. */
const USELESS = 0.05;

export const isLong = (pictures: number, isTurned = false) => pictures >= (isTurned ? LONG_TURNED : LONG);
export const inHalf = (picture: number) => picture % 2 === 0;
/** How many of so many pictures are mostly looked at. */
export const mostly = (pictures: number, isTurned = false) => (isLong(pictures, isTurned) ? Math.ceil(pictures / 2) : pictures);

/** Whether half the pictures do. `shown` are those of them with the object in it, `positions` how it lay in them. */
export function isEnough(shown: number[], positions: number[][]): boolean {
  if (positions.length !== 1) return false;
  const used = new Set(positions[0]);
  const lost = shown.map((picture) => !used.has(picture));
  // Two in a row may be another side that was only held up for a moment.
  if (lost.some((one, i) => one && lost[i + 1])) return false;
  return lost.filter(Boolean).length <= shown.length * USELESS;
}

/** Pictures on either side of a doubtful one that are looked at as well. */
const AROUND = 3;

/**
 * For an object that was moved after a long stretch in which it lay still: half
 * of that stretch, and every picture around the ones that show it otherwise.
 * That may be nearly all of them, and is all when no stretch was long. The cameras
 * of the half are good for those as well. Undefined when it never lay still.
 */
export function whichToAdd(pictures: number, shown: number[], positions: number[][]): Set<number> | undefined {
  const longest = positions.reduce<number[]>((most, one) => (one.length > most.length ? one : most), []);
  if (!longest.length) return undefined;
  const all = Array.from({ length: pictures }, (_, i) => i);
  // Those of no use in between count too, as every picture around them is added. A real cube had 23 to 26 of 24 to 26.
  if (shown.filter((picture) => picture >= longest[0] && picture <= longest.at(-1)!).length < LONG / 2) return new Set(all);
  const still = new Set(longest);
  const doubtful = shown.filter((picture) => !still.has(picture));
  return new Set(all.filter((i) => inHalf(i) || doubtful.some((picture) => Math.abs(picture - i) <= AROUND)));
}
