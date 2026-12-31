// Notices a thin part that sticks out of the object, such as a drinking straw.
// Asked for the whole object, the model leaves it out and is surer without it.
// But among its answers to larger boxes there mostly is one with it: in 26 of 33
// pictures of a juice box. So those are looked through, which costs nothing, and
// only when there is one the model gets two more questions, or up to four when
// it reaches out of the view.
//
// The danger is a cable. The model takes those along just as gladly, and was
// surer of some than of the straw. What tells them apart is how they lie.

import { withoutThin } from '../shape/body';
import { findRest, type Answer, type Found, type Prompt } from './findObject';
import { areaOf, boxAround, deepestPoint, GRID, INSIDE, sharedArea, spreadPoints, thicker, tidy, type Box, type Point } from './masks';
import { boxIn, frameOf, moved, pictureIn, pointIn, reachesRim, regionOf, viewWith, type PictureSize, type View } from './views';

// All lengths are in object sizes: the side of a square with its area.
/** Shorter ones are rough edges. The straw was 0.4 to 0.8 long. */
const LONG = 0.3;
/** It hangs on the object by its end, so by no more than about its width. */
const ROOT = 0.11;
/** Its other end is away from the object by this much of its length. Something that touches the object with its middle, or lies along it, is not. */
const AWAY = 0.8;
/** Of it, this much was not in the outline yet. That often has a stub of it. */
const NEW = 0.35;
/** Outlines end up to this many pixels before the edge of the picture. */
const SHY = 3;

/** An answer that shows it has to hold the object, and may be this much smaller or larger with it. */
const HOLDS = 0.95;
const LEAST = 1.01;
const MOST = 1.25;
/** So sure the model has to be of the answer that shows it, of the object with it, and of it alone. The straw got at least 0.87, 0.93 and 0.83. */
const HINT = 0.85;
const SURE = 0.93;
const SURE_ALONE = 0.8;
/** Asked for the object with it, the model may add this much else, in areas of the object. */
const ELSE = 0.08;
/** Asked for it alone, the model has to show this much of it, and no more than that besides. A cable goes on. */
const SAME = 0.85;
const MORE = 0.2;
/** Outlines of something this thin differ by this many pixels all around. */
const SOFT = 2;

/** The longest new thin part, as an outline of its own. Null when there is none that belongs to the object. `picture` is where the picture lies, which may be larger than the view. */
export const strandOn = (mask: Uint8Array, object: Uint8Array, picture: Box): Uint8Array | null => strandsOn(mask, object).find((strand) => !runsOn(strand, picture)) ?? null;

/** All new thin parts that hang on the object by their end, longest first. */
function strandsOn(mask: Uint8Array, object: Uint8Array): Uint8Array[] {
  const { body, share } = withoutThin({ mask, width: GRID, height: GRID });
  if (!share || share === 1) return [];
  const side = Math.sqrt(areaOf(object)) * GRID;
  const thin = (i: number) => mask[i] >= INSIDE && body[i] < INSIDE;
  const steps = new Int32Array(mask.length);
  const found: { part: number[]; length: number }[] = [];
  // Every thin part is walked through from where it hangs on the object, so `steps` ends up as the way back to there.
  for (const root of patches(mask.length, (i) => thin(i) && neighbours(i).some((n) => body[n] >= INSIDE))) {
    const part = [...root];
    for (const i of root) steps[i] = 1;
    for (const i of part) {
      for (const n of neighbours(i)) {
        if (!thin(n) || steps[n]) continue;
        steps[n] = steps[i] + 1;
        part.push(n);
      }
    }
    const end = part.at(-1)!;
    const length = steps[end];
    if (length < LONG * side || acrossOf(root) > ROOT * side) continue;
    if (part.filter((i) => object[i] < INSIDE).length < NEW * part.length || distanceTo(body, end) < AWAY * length) continue;
    found.push({ part, length });
  }
  return found.sort((a, b) => b.length - a.length).map(({ part }) => {
    const strand = new Uint8Array(mask.length);
    for (const i of part) strand[i] = 255;
    return strand;
  });
}

interface InView {
  found: Found;
  view: View;
}

/** The object with a thin part that some of the `answers` so far show, which were given in the same view. Null when there is none, or when the model does not see it that way. */
export async function addStrand(askIn: (view: View) => (prompt: Prompt) => Promise<Answer>, { found, view }: InView, answers: Answer[], size: PictureSize): Promise<InView | null> {
  const picture = pictureIn(size, view);
  const strand = strandAmong(answers, found, picture);
  if (!strand) return null;
  const mask = found.mask.map((value, i) => Math.max(value, strand[i]));
  // With a point on it the model showed all of the straw, and without one often half.
  const points = [...spreadPoints(found.mask, deepestPoint(found.mask), 2), deepestPoint(strand)];
  const prompt = { points, box: boxAround(mask)! };
  if (!reachesRim(prompt.box, view, size)) {
    const answer = await askIn(view)(prompt);
    const whole = { ...answer, prompt, area: areaOf(answer.mask) };
    const fits = holds(whole, found.mask) && sharedArea(whole.mask, strand) >= SAME * areaOf(strand) && beyond(whole.mask, mask) <= ELSE * found.area;
    // Asked for all of it, the model may show that it runs on to the edge of the picture.
    const known = thicker(mask, GRID, SOFT);
    const ends = !runsOn(whole.mask.map((value, i) => (known[i] >= INSIDE ? 0 : value)), picture);
    return fits && ends && (await endsThere(askIn(view), strand, found.mask)) ? { found: whole, view } : null;
  }
  const region = regionOf(prompt.box, view);
  const wide = viewWith(region, size);
  const place = ({ x, y }: Point) => pointIn({ x: view.x + x * view.size, y: view.y + y * view.size }, wide);
  const whole = await findRest(askIn(wide), { ...found, mask, prompt, area: areaOf(mask) }, place, boxIn(region, wide));
  const object = moved(found.mask, view, wide);
  if (!whole || !holds(whole, object)) return null;
  // Its end was not in sight before.
  const all = strandOn(tidy(whole.mask, GRID), object, frameOf(size, wide));
  return all && (await endsThere(askIn(wide), all, object)) ? { found: whole, view: wide } : null;
}

/** The largest one in any answer that shows the object and little else, unless another shows it running on to the edge of the picture. */
function strandAmong(answers: Answer[], object: Found, picture: Box): Uint8Array | null {
  let largest: Uint8Array | null = null;
  const cables: Uint8Array[] = [];
  for (const { mask, confidence } of answers) {
    const times = areaOf(mask) / object.area;
    if (confidence < HINT || times < LEAST || times > MOST || sharedArea(mask, object.mask) < HOLDS * object.area) continue;
    const strands = strandsOn(tidy(mask, GRID), object.mask);
    cables.push(...strands.filter((strand) => runsOn(strand, picture)));
    const strand = strands.find((one) => !runsOn(one, picture));
    if (strand && (!largest || areaOf(strand) > areaOf(largest))) largest = strand;
  }
  return largest && cables.some((cable) => sharedArea(cable, largest!) >= SAME * areaOf(largest!)) ? null : largest;
}

const holds = ({ mask, confidence }: Answer, object: Uint8Array) => confidence >= SURE && sharedArea(mask, object) >= HOLDS * areaOf(object);
/** Share of the view that is in the first outline and clearly outside the other. */
const beyond = (mask: Uint8Array, other: Uint8Array) => areaOf(mask) - sharedArea(mask, thicker(other, GRID, SOFT));

/** Whether the model sees the thin part as something that ends where it does, or at the object. */
async function endsThere(ask: (prompt: Prompt) => Promise<Answer>, strand: Uint8Array, object: Uint8Array): Promise<boolean> {
  const size = areaOf(strand);
  const { mask, confidence } = await ask({ points: spreadPoints(strand, deepestPoint(strand), 3), box: boxAround(strand)! });
  return confidence >= SURE_ALONE && sharedArea(mask, strand) >= SAME * size && beyond(mask, strand.map((value, i) => Math.max(value, object[i]))) <= MORE * size;
}

function neighbours(i: number): number[] {
  const x = i % GRID;
  return [...(x > 0 ? [i - 1] : []), ...(x < GRID - 1 ? [i + 1] : []), ...(i >= GRID ? [i - GRID] : []), ...(i < GRID * (GRID - 1) ? [i + GRID] : [])];
}

/** Pixels that hang together, corners included. */
function patches(count: number, is: (i: number) => boolean): number[][] {
  const seen = new Set<number>();
  const found: number[][] = [];
  for (let from = 0; from < count; from++) {
    if (seen.has(from) || !is(from)) continue;
    const patch = [from];
    seen.add(from);
    for (const i of patch) {
      for (const n of neighbours(i).flatMap((m) => [m, ...neighbours(m)])) {
        if (seen.has(n) || !is(n)) continue;
        seen.add(n);
        patch.push(n);
      }
    }
    found.push(patch);
  }
  return found;
}

const apart = (a: number, b: number) => Math.hypot((a % GRID) - (b % GRID), Math.floor(a / GRID) - Math.floor(b / GRID));
const acrossOf = (pixels: number[]) => pixels.reduce((most, a) => pixels.reduce((m, b) => Math.max(m, apart(a, b)), most), 0);
const distanceTo = (mask: Uint8Array, from: number) => mask.reduce((least, value, i) => (value >= INSIDE ? Math.min(least, apart(i, from)) : least), Infinity);

/** Whether it goes on past the edge of the picture, as cables do. */
function runsOn(strand: Uint8Array, { left, top, right, bottom }: Box): boolean {
  return strand.some((value, i) => {
    const [x, y] = [i % GRID, Math.floor(i / GRID)];
    return value >= INSIDE && (x < left * GRID + SHY || y < top * GRID + SHY || x >= right * GRID - SHY || y >= bottom * GRID - SHY);
  });
}
