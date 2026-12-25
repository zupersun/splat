// Follows the object from the tapped picture through the ones next to it, in one
// direction. The model remembers the tapped picture and the last few, so it keeps
// hold of an object that is turned, laid on its side or partly hidden. The
// pictures may still be coming in: nothing here looks ahead.

import { withoutThin } from '../shape/body';
import { thinIn, type Prompt } from './findObject';
import { areaOf, boxAround, deepestPoint, GRID, INSIDE, spreadPoints, tidy } from './masks';
import { cutFrom, cutOff, longSide, moved, regionOf, viewAround, type PictureSize, type Region, type View } from './views';

export interface Seen {
  mask: Uint8Array;
  view: View;
  confidence: number;
  /** The model's opinion on whether the object is in the view at all. */
  visible: boolean;
}
export interface Eyes {
  /** Forgets everything, and outlines what the prompt points at. */
  start(picture: number, view: View, prompt: Prompt): Promise<Seen>;
  /** Outlines the same thing in another picture. */
  follow(picture: number, view: View): Promise<Seen>;
}
export interface Start {
  picture: number;
  view: View;
  prompt: Prompt;
  /** It has parts as thin as a straw in this picture, or nothing else. In a view with room to spare those are only a few pixels wide, and got lost in every fifth picture. */
  thin?: 'parts' | 'all';
}

/** The view is this many times the size of the object. At 1.7 the object jumped out of it, at 2.2 nothing went wrong. */
const ROOM = 2.4;
/** Views smaller than this share of the picture's short side only blow up blur. */
const MIN_VIEW = 0.5;
/** Below this the outline is guesswork. */
const DOUBTFUL = 0.6;
/** Wanted when the object was not in the picture before: something else may have taken its place. */
const BACK = 0.95;
/** Sure enough to start again from. */
const GOOD = 0.9;
/** An outline that grows this much from one picture to the next may have taken a hand along. */
const GREW = 1.35;
/** A second outline is another opinion, not the same one, when it is this much smaller. */
const SMALLER = 0.8;
/** An outline this much larger or smaller than the last one is of something else. In the scans tried, neighbours stayed under 2. While it is out of sight it can change more: that much again for every picture. */
const JUMP = 2.5;

/** For a second, closer look at an object with thin parts. */
const CLOSE = 1.35;
/** It counts when it shows about as much of the object, or more, because the first look missed a part. */
const [LESS, MORE] = [0.9, 1.4];
const SURE = 0.8;

interface Look {
  index: number;
  view: View;
}
/** An outline of a whole picture that was made before. */
export interface Earlier {
  index: number;
  mask: Uint8Array;
  width: number;
  confidence: number;
  /** What `Follower.thin` was after it. */
  thin?: boolean;
}
/** Shown this many of the last pictures again, the model went on exactly as if nothing had been asked in between. With 6, outlines differed by 1 to 3 percent. */
export const REMEMBERS = 16;

export class Follower {
  private readonly short: number;
  private last: Region;
  /** The last picture it was sure of, to show the model again when that lost track. */
  private good: () => Start;
  private goodIndex: number;
  /** For how many pictures it has been out of sight. */
  private lost = 0;
  private size = 0;
  /** What the model has in mind: what it was shown last, and what it has looked at since. */
  private shown: Start;
  private looks: Look[] = [];
  private interrupted = false;
  /** Whether thin parts were seen so far. A hand may have hidden the handle in the tapped picture, or it was behind the mug. */
  thin: boolean;

  constructor(
    private readonly eyes: Eyes,
    private readonly picture: PictureSize,
    private readonly start: Start,
  ) {
    this.short = Math.min(picture.width, picture.height);
    this.last = regionOf(start.prompt.box, start.view);
    this.good = () => start;
    this.goodIndex = start.picture;
    this.shown = start;
    this.thin = start.thin !== undefined;
  }

  /** Outlines the tapped picture. */
  async begin(): Promise<Seen> {
    const first = await this.show(this.start);
    this.last = regionIn(first) ?? this.last;
    this.size = sizeOf(first);
    return first;
  }

  /**
   * Goes on after pictures that were outlined earlier, instead of `begin`. These
   * are the last ones with the object, and since then it was out of sight in
   * `lost` more.
   */
  resume(earlier: Earlier[], lost: number): void {
    const { picture } = this;
    for (const { index, mask, width, confidence, thin } of earlier) {
      this.thin ||= thin === true;
      const see = (view: View): Seen => ({ mask: cutFrom(mask, width, view, picture), view, confidence, visible: true });
      this.last = regionIn(see(viewAround(this.last, Math.max(picture.width, picture.height), picture))) ?? this.last;
      const seen = see(this.near());
      this.size = sizeOf(seen);
      this.looks.push({ index, view: seen.view });
      const close = this.closer(seen);
      if (close) this.looks.push({ index, view: close });
      this.remember(index, seen);
    }
    this.lost = lost;
    this.interrupt();
  }

  /** Call when the model was asked about something else, because then it has forgotten this object. */
  interrupt(): void {
    this.interrupted = true;
  }

  /** Numbers of the pictures that it may want to see again. */
  get needs(): number[] {
    return [this.start.picture, this.goodIndex, this.shown.picture, ...this.looks.map(({ index }) => index)];
  }

  /** Null when the object is not in the picture, or not clearly. */
  async next(index: number): Promise<Seen | null> {
    const { picture, size, lost } = this;
    if (this.interrupted) await this.remind();
    const jump = JUMP * (1 + lost);
    const usable = (seen: Seen) => clear(seen) && (!lost || seen.confidence >= BACK) && (!size || (sizeOf(seen) < size * jump && sizeOf(seen) > size / jump));
    const better = (a: Seen, b: Seen) => {
      if (usable(a) !== usable(b)) return usable(a) ? a : b;
      const [offA, offB] = [a, b].map((seen) => cutOff(seen.mask, seen.view, picture));
      if (offA !== offB) return offA ? b : a;
      return b.confidence > a.confidence ? b : a;
    };
    let seen = await this.look(index, this.near());
    if (!usable(seen) || cutOff(seen.mask, seen.view, picture)) {
      const wide = viewAround(this.last, Math.max(this.short, longSide(this.last) * ROOM), picture);
      seen = better(seen, await this.look(index, wide));
      const all = viewAround(this.last, Math.max(picture.width, picture.height), picture);
      for (const [shown, view] of [[this.good, wide], [() => this.start, all]] as const) {
        if (usable(seen)) break;
        // What it remembers of the last pictures misleads it. Show it a good one and ask again.
        await this.show(shown());
        seen = better(seen, await this.look(index, view));
      }
    }
    if (usable(seen) && size && sizeOf(seen) > GREW * size) {
      await this.show(this.good());
      const again = await this.look(index, seen.view);
      if (again.visible && again.confidence >= GOOD && sizeOf(again) < SMALLER * sizeOf(seen)) seen = again;
      // The object fits this view with room to spare, so what runs out of it is an arm.
      else if (cutOff(seen.mask, seen.view, picture)) seen = { ...seen, visible: false };
    }
    if (!usable(seen)) {
      this.lost++;
      return null;
    }
    this.thin ||= thinIn(seen.mask) !== undefined;
    const close = this.closer(seen);
    if (close) {
      const finer = await this.look(index, close);
      const share = sizeOf(finer) / sizeOf(seen);
      if (finer.visible && finer.confidence >= SURE && share > LESS && share < MORE && !cutOff(finer.mask, close, picture)) seen = { ...finer, mask: together(finer, seen) };
    }
    this.lost = 0;
    this.size = sizeOf(seen);
    this.last = regionIn(seen)!;
    this.remember(index, seen);
    return seen;
  }

  private near(): View {
    return viewAround(this.last, Math.max(this.short * MIN_VIEW, longSide(this.last) * ROOM), this.picture);
  }

  private closer(seen: Seen): View | null {
    if (!this.thin) return null;
    const region = regionIn(seen)!;
    // As large as it was before, in case a part is missing now.
    const view = viewAround(region, Math.max(this.short * MIN_VIEW, Math.max(longSide(region), longSide(this.last)) * CLOSE), this.picture);
    return view.size < seen.view.size ? view : null;
  }

  private remember(index: number, seen: Seen): void {
    if (seen.confidence < GOOD || cutOff(seen.mask, seen.view, this.picture)) return;
    this.good = () => ({ picture: index, view: seen.view, prompt: promptFor(seen.mask) });
    this.goodIndex = index;
  }

  private show(start: Start): Promise<Seen> {
    this.shown = start;
    this.looks = [];
    return this.eyes.start(start.picture, start.view, start.prompt);
  }

  private look(index: number, view: View): Promise<Seen> {
    // With two looks at every picture it takes twice as many.
    this.looks = [...this.looks, { index, view }].slice(-REMEMBERS * (this.thin ? 2 : 1));
    return this.eyes.follow(index, view);
  }

  /** Shows the model again what it had in mind. */
  private async remind(): Promise<void> {
    this.interrupted = false;
    const { shown, looks } = this;
    await this.show(shown);
    for (const { index, view } of looks) await this.look(index, view);
  }
}

/** Asks for exactly what an outline shows. */
export const promptFor = (mask: Uint8Array): Prompt => ({ points: spreadPoints(mask, deepestPoint(mask), 3), box: boxAround(mask)! });

const clear = (seen: Seen) => seen.visible && seen.confidence >= DOUBTFUL && boxAround(seen.mask) !== null;

/**
 * What the closer look shows, in its view, with the thin parts of the first
 * one. The shape only keeps what every picture shows, so a gap in a thin part
 * costs that part. But only thin parts: with all that either look showed,
 * 39% of the openings of a mug's handle was closed, and now 12%.
 */
function together({ mask, view }: Seen, first: Seen): Uint8Array {
  const whole = tidy(first.mask, GRID);
  const { body } = withoutThin({ mask: whole, width: GRID, height: GRID });
  const thin = moved(whole.map((value, i) => (body[i] >= INSIDE ? 0 : value)), first.view, view);
  return mask.map((value, i) => Math.max(value, thin[i]));
}

/** In square pixels of the picture, up to a constant. */
const sizeOf = ({ mask, view }: Seen) => areaOf(mask) * view.size ** 2;

function regionIn({ mask, view }: Seen): Region | null {
  const box = boxAround(mask);
  return box && regionOf(box, view);
}

