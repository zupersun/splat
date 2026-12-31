// The model follows an object by what it has seen of it so far. When somebody
// turns the object over, it may only know a part again: of a furry toy it went
// on with the fur, and left out the cloth hood that is half of it. Asked afresh,
// with a box around more than that part, it sees all of the toy. So once the
// object lies still again, it is asked, and what it says counts if it holds what
// was followed and more, in two pictures. A hand that is still there has moved
// by the second, or makes the object larger than it was before.

import { alike, type Portrait } from '../capture/portrait';
import type { Picked } from './engine';
import { grown, thinIn, type Prompt } from './findObject';
import type { Eyes, Seen } from './followObject';
import { areaOf, boxAround, deepestPoint, sharedArea, spreadPoints } from './masks';
import { boxIn, longSide, moved, regionOf, viewAround, type PictureSize } from './views';

/** Neighbouring pictures that are less alike than this: it is being turned. */
const TURNING = 0.5;
/** From this on it lies still. */
const STILL = 0.6;
/** Pictures that are asked about after every turn, at most. */
const PICTURES = 5;
/** The view, in sizes of what was followed. */
const ROOM = 3;
/** Boxes to ask with are this much larger on every side, in the same sizes. */
const BOXES = [0.2, 0.45, 0.8];
/** Two pictures have to say the same, so each may be a little less sure than a tap. */
const SURE = 0.9;
/** Worth another question. */
const LIKELY = 0.7;
/** What doubling the size is worth in confidence, as after a tap. */
const SIZE_BONUS = 0.03;
/** So much of what was followed is in the answer. */
const HOLDS = 0.9;
/** An answer this much larger has a part that was missing. */
const LARGER = 1.08;
/** Below this share of its size before the turn, a part was probably lost. A toy without its hood kept half. A pouch that was whole kept 0.8, and a laptop would have been added to it. */
const LOST = 0.7;
/** Compared with the object before the turn, which may show a larger side now. */
const MOST = 1.25;
/** Two answers show the same when their sizes differ by less than this. */
const AGREES = 1.1;

export class SecondLook {
  /** What the last picture showed, undefined until there was one. `share` is that of the picture which the object filled. */
  private last: { portrait: Portrait | null; share: number } | undefined;
  /** How many pictures may still be asked about since it was turned. */
  private left = 0;
  /** What it filled before that. */
  private before = 0;
  /** The last answer, if it may be right: how many times as large as what was followed, and what it looks like. */
  private answer: { larger: number; portrait: Portrait | null } | null = null;
  /** Whether the model was asked about something in the last picture. */
  asked = false;

  constructor(
    private readonly eyes: Pick<Eyes, 'start'>,
    private readonly size: PictureSize,
  ) {}

  /** Goes on after pictures that were outlined earlier. */
  resume(earlier: { portrait: Portrait | null; share: number }[]): void {
    for (const { portrait, share } of earlier) if (this.wants(portrait, share)) this.left--;
  }

  /** What to follow from here on instead, or null to go on as before. `portraitOf` is for the same picture. */
  async after(index: number, seen: Seen | null, portrait: Portrait | null, portraitOf: (seen: Seen) => Promise<Portrait | null>): Promise<Picked | null> {
    const share = seen ? (areaOf(seen.mask) * seen.view.size ** 2) / (this.size.width * this.size.height) : 0;
    this.asked = this.wants(portrait, share) && seen !== null;
    if (!this.asked) return null;
    this.left--;
    const earlier = this.answer;
    const found = await this.ask(index, seen!, share);
    this.answer = found && { larger: found.larger, portrait: await portraitOf(found.seen) };
    if (!found || !earlier?.portrait || !this.answer?.portrait) return null;
    if (Math.max(earlier.larger, found.larger) > AGREES * Math.min(earlier.larger, found.larger)) return null;
    // A piece of the table looks different in every picture.
    if (alike(earlier.portrait, this.answer.portrait) < STILL) return null;
    this.left = 0;
    return found.object;
  }

  /** Whether it was turned, lies still again, and is much smaller than before. */
  private wants(portrait: Portrait | null, share: number): boolean {
    const { last } = this;
    this.last = { portrait, share };
    if (!last) return false;
    const same = last.portrait && portrait ? alike(last.portrait, portrait) : 0;
    if (same < TURNING) {
      if (!this.left) this.before = last.share;
      [this.left, this.answer] = [PICTURES, null];
    }
    return this.left > 0 && same >= STILL && share < LOST * this.before;
  }

  private async ask(index: number, { mask, view: from }: Seen, share: number): Promise<{ object: Picked; larger: number; seen: Seen } | null> {
    const region = regionOf(boxAround(mask)!, from);
    const view = viewAround(region, longSide(region) * ROOM, this.size);
    const followed = moved(mask, from, view);
    const inside = spreadPoints(followed, deepestPoint(followed), 3);
    let best: { object: Picked; larger: number; worth: number; seen: Seen } | null = null;
    const look = async (prompt: Prompt, sure: number): Promise<Uint8Array | null> => {
      const answer = await this.eyes.start(index, view, prompt);
      const { mask: whole, confidence } = answer;
      const larger = areaOf(whole) / areaOf(followed);
      const holds = sharedArea(whole, followed) >= HOLDS * areaOf(followed);
      if (confidence < sure || !holds || larger < LARGER || larger * share > MOST * this.before) return null;
      const worth = confidence + SIZE_BONUS * Math.log2(larger);
      if (confidence >= SURE && (!best || worth > best.worth)) best = { larger, worth, seen: answer, object: { picture: index, view, prompt, thin: thinIn(whole), kept: { added: [], removed: [] } } };
      return whole;
    };
    for (const by of BOXES) {
      const whole = await look({ points: inside, box: grown(boxIn(region, view), by) }, LIKELY);
      // Its own box is a better question than the guess that led to it.
      if (whole) await look({ points: spreadPoints(whole, deepestPoint(whole), 3), box: boxAround(whole)! }, SURE);
    }
    return best;
  }
}
