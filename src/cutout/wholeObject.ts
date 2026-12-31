// From a tap to all of what a person would pick up. Close up the model likes to
// stop at a part: a tissue box without the paper that sticks out, a key without
// its loop. In a view of the whole picture it mostly shows all of it.

import { findObject, thinIn, type Answer, type Found, type Prompt } from './findObject';
import { areaOf, boxAround, sharedArea, spreadPoints, type Point } from './masks';
import { boxIn, frameOf, longSide, moved, pointIn, regionOf, viewAround, type PictureSize, type Region, type View } from './views';

/** What a tap found in one view, and all answers that the model gave, as they are in that view. */
export interface Tapped {
  found: Found;
  view: View;
  answers: Answer[];
}
type AskIn = (view: View) => (prompt: Prompt) => Promise<Answer>;

/** Below this the object may not fit the view close to the tap at all. */
const CONVINCING = 0.9;
/** For a view that fits an object, as many times its size, and as a share of the picture's short side. */
const ROOM = 1.35;
const MIN_VIEW = 0.5;
/**
 * What doubling the size is worth in confidence. A cup that seemed to touch the
 * box in front of it made the model 0.01 less sure, and so did a whole figure
 * instead of its head.
 */
const SIZE_BONUS = 0.02;
/** With less than this to gain it is the same thing, and the view close by drew it finer. Some answers even had a hole in them, for the inside of a shoe. */
const LARGER = 1.03;
/** The larger one has nearly all of the other. */
const HOLDS = 0.9;
/** So much of an outline shows again in another view. What is thin is mostly edge, so less of it. */
const AGAIN = 0.8;
const AGAIN_THIN = 0.65;

/** Null when there is nothing at the tap, which is in shares of the picture. */
export async function findWhole(askIn: AskIn, tap: Point, size: PictureSize): Promise<Tapped | null> {
  const at = { x: tap.x * size.width, y: tap.y * size.height };
  const [near, all] = viewsOf(at, size);
  const close = await look(askIn, at, near, size);
  if (near.size === all.size) return close;
  const convinced = close !== null && close.found.confidence >= CONVINCING;
  const wide = await look(askIn, at, all, size, convinced ? regionOf(boxAround(close.found.mask)!, near) : undefined);
  if (!close || !wide) return close ?? wide;
  if (!holds(wide, close)) return !convinced && wide.found.confidence > close.found.confidence ? wide : close;
  // How sure the model is depends on the view as well, so both are asked for again, each in a view that fits it.
  const whole = await fitting(askIn, at, wide, size);
  const part = whole && (await fitting(askIn, at, close, size));
  return whole && isLarger(whole, close) && worthOf(whole) > worthOf(part ?? close) ? whole : close;
}

/** Close to the tap, and the whole picture. */
function viewsOf({ x, y }: Point, size: PictureSize): [View, View] {
  const around = (side: number) => viewAround({ left: x, top: y, right: x, bottom: y }, side, size);
  return [around(Math.min(size.width, size.height)), around(Math.max(size.width, size.height))];
}

/** With `part`, only for something larger than that. */
async function look(askIn: AskIn, at: Point, view: View, size: PictureSize, part?: Region): Promise<Tapped | null> {
  const answers: Answer[] = [];
  const ask = askIn(view);
  const found = await findObject(async (prompt) => {
    const answer = await ask(prompt);
    answers.push(answer);
    return answer;
  }, pointIn(at, view)!, frameOf(size, view), part && boxIn(part, view));
  return found && { found, view, answers };
}

/** The same thing in a view that fits it. Null when the model sees something else there. */
async function fitting(askIn: AskIn, at: Point, { found, view, answers }: Tapped, size: PictureSize): Promise<Tapped | null> {
  const region = regionOf(boxAround(found.mask)!, view);
  const fit = viewAround(region, Math.max(Math.min(size.width, size.height) * MIN_VIEW, longSide(region) * ROOM), size);
  const same = moved(found.mask, view, fit);
  const tap = pointIn(at, fit)!;
  let best: Found | null = null;
  for (const points of [[tap], spreadPoints(same, tap, 3)]) {
    const prompt: Prompt = { points, box: boxIn(region, fit) };
    const answer = await askIn(fit)(prompt);
    if (!best || answer.confidence > best.confidence) best = { ...answer, prompt, area: areaOf(answer.mask) };
  }
  if (!best || !isSame(best.mask, same)) return null;
  return { found: best, view: fit, answers: answers.map((answer) => ({ ...answer, mask: moved(answer.mask, view, fit) })) };
}

const sizeOf = ({ found, view }: Tapped) => found.area * view.size ** 2;
const isLarger = (one: Tapped, other: Tapped) => sizeOf(one) > LARGER * sizeOf(other);
const worthOf = (tapped: Tapped) => tapped.found.confidence + SIZE_BONUS * Math.log2(sizeOf(tapped));

function holds(all: Tapped, part: Tapped): boolean {
  const mask = moved(part.found.mask, part.view, all.view);
  return sharedArea(all.found.mask, mask) >= HOLDS * areaOf(mask);
}

function isSame(mask: Uint8Array, other: Uint8Array): boolean {
  const both = sharedArea(mask, other);
  return both / (areaOf(mask) + areaOf(other) - both) >= (thinIn(other) === 'all' ? AGAIN_THIN : AGAIN);
}
