// Decides what is still missing and when there is enough. It goes by the sides
// of the object that were filmed, so it makes no difference whether the person
// walked or turned the object, and moving the phone without seeing a new side
// counts for nothing. Nor does a side that the build could not use.

import type { Outline } from '../cutout/outliner';
import type { Pace } from './framePicker';
import { Rests, type Seen } from './rests';
import { turnTo, type Look } from './sides';

export const SECTORS = 16;
const SECTOR = 360 / SECTORS;
/** A side filmed from this many degrees higher or lower is worth having too. */
const OTHER_HEIGHT = 12;
/** Milliseconds that people get to answer the message that the scan ends: to lay the object down or turn it once more, or just to read it. */
const [INVITED, PATIENCE] = [15_000, 6000];
/** Once they did show more, they know. In the test films, turning the object again takes up to 7 seconds. */
const INVITED_AGAIN = 9000;
/** Something moves at the object as long as pictures of that come in. After the last of them it takes this long to be sure that nothing will come. */
const BUSY = 15_000;
/** Whoever holds still for this long and then goes on, though there was enough, wants to show more. */
const BREAK = 4000;
/** Hands shake by less than this many degrees. */
const MOVED = 10;
/** Without anything new for this long, the page says so. */
const STALE = 5000;
/** Turning the object takes less than this. */
const COVERED = 8000;
/** Whoever goes back this many degrees from the outermost side seems to have no way further. */
const TURNED_BACK = 25;
const AT_END = 10;
/** Of something that shows only part of itself, at least this many degrees have to be filmed. */
const LEAST_ARC = 45;
/** The whole of it is gone over again before the scan ends, but never more than this. */
const MOST_AGAIN = 120;
/** A flat thing on a wall is well filmed from this many degrees. */
const FLAT_ARC = 50;
/** Every time the object is put down, the build finds its cameras and its shape anew. For that it needs this many pictures, from over so many degrees. */
const [REST_PICTURES, REST_ARC] = [5, 35];
/** Milliseconds between two pictures of an object that was just turned, though nothing moves. People pause for one and a half to five seconds between turns. */
const EVERY = 350;
/** Of a side that is new, so many pictures more are taken during a longer pause, at this pace. */
const [MORE_PICTURES, MORE_EVERY] = [3, 1200];
/** A hand that stays for more pictures than this is filmed ever more rarely. */
const HAND_PICTURES = 6;
/** One look at the object shows this many degrees of it well enough. */
const ONE_LOOK = 45;
/** Seen from this many degrees, no side is more than 45 degrees away from the closest picture. */
const ALL_SHOWN = 270;
/** Turned at least twice and seen from this many degrees, it may have been all the person wants to show. */
const PERHAPS_SHOWN = 180;
/** After going back this many degrees, nobody can say which sides are missing. Perhaps there is no way further. */
const WENT_BACK = 60;

/** Whoever comes back to a scan that had ended wants to show something. Before so many sides were filmed since, only they can end it. */
const MORE = 4;

/** Pictures that a sector usually takes. */
const USUAL = 4;
/** Even further apart, 18 degrees, and the solver may lose its way. */
const MOST_SPARING = 3;
/** With so many pictures from an earlier pass, which was at least this many milliseconds ago, from this many degrees around, another adds nothing but time to the build. */
const [COVERED_BY, EARLIER, AROUND] = [2, 8000, 12];
/** Then pictures are taken this much further apart. The object may have been turned and look the same, so there still have to be some. */
const COVERED_SPARING = 2;

/** 'reached' is for something that shows only part of itself: both ends were seen. The next three are for somebody who turns the object: 'turning' while they do, 'hold' while it is filmed as it lies now, and 'settle' when the phone has to go around it a little. 'more' is for somebody who came back to a scan that had ended. */
export type Say = 'more' | 'start' | 'flat' | 'missing' | 'turning' | 'hold' | 'settle' | 'nothing-new' | 'covered' | 'gone' | 'reached' | 'last-side' | 'enough' | 'again';

export interface Progress {
  /** Sides that were filmed, clockwise from the first. When nobody knows which they were, just how much of the way round. */
  filled: boolean[];
  /** The side in the picture now. Undefined until it is known. */
  here?: number;
  say: Say;
  /** Sides without a picture, as seen from where the scan began. Only those that are certain. */
  missing: ('front' | 'left' | 'back' | 'right')[];
  /** Nobody knows which sides are missing. */
  isGuess: boolean;
}

/** What all pictures so far add up to. */
interface Sum {
  all: Seen[];
  usable: Set<number>;
  latest: Seen | undefined;
  /** Since when it was not clear, and how many pictures in a row were not. */
  unclearAt: number | undefined;
  unclear: number;
  /** How often the object was put down so that it showed something else. */
  turns: number;
  /** The phone stayed where it was meanwhile. */
  isPhoneStill: boolean;
  /** Clear pictures of the way it lies now, if that is not how it lay first, and whether the phone went anywhere while that changed or since. */
  resting: number | undefined;
  hasWalked: boolean;
  /** It shows a side from before, though it was turned. */
  isKnownSide: boolean;
  /** It was put down and not yet filmed from enough places. */
  isThin: boolean;
  /** The last picture shows a side that is filmed well enough from this height. */
  isCovered: boolean;
  located: boolean[];
  /** Degrees of the object that the build can show. */
  shown: number;
  /** All the way round while it lay the same way. */
  isRound: boolean;
  isEnough: boolean;
  /** Something changed after there was enough: it was laid down differently, most likely. */
  isShownAgain: boolean;
  knowsSides: boolean;
  wentBack: boolean;
  /** When something new was filmed, and when the phone last moved on. */
  newAt: number;
  movedAt: number;
  /** Views filmed since the person came back. All count, also those from before. */
  newSince: number;
}

export class Coverage {
  private readonly rests = new Rests();
  /** The last sum, until something is added. */
  private known: Sum | undefined;
  private flat = false;
  private blind = false;
  private hasEndedBefore = false;
  /** When the person came back, after all earlier pictures were added again. */
  private backAt: number | undefined;
  /** When filming went on after a pause. */
  private wentOnAt = -Infinity;
  /** The message on screen that says that the scan ends, and since when it is there. */
  private lastWords: { text: string; since: number } | undefined;

  /** Call for every picture, in order. `now` is when it was understood, in milliseconds. `focus` is how sharp it is. */
  add(look: Look, now: number, picture: number, focus?: number): void {
    this.rests.add(picture, look, now, focus);
    if (!look.unsure) this.flat = look.flat;
    this.blind ||= !!look.blind;
    this.known = undefined;
  }

  /** What the outline of a picture shows, usually a moment after that was added. */
  outlined(picture: number, { mask, portrait }: Pick<Outline, 'mask' | 'portrait'>): void {
    // Outlines from storage may be older than portraits.
    if (mask && portrait === undefined) return;
    this.rests.outlined(picture, mask && portrait ? portrait : null);
    this.known = undefined;
  }

  /** The message that is on screen from now on, if that says that the scan ends. Without one it never does. */
  told(text: string | undefined, now: number): void {
    if (text !== this.lastWords?.text) this.lastWords = text === undefined ? undefined : { text, since: now };
  }

  /** What every picture so far shows, and whether the build can use it. */
  get filmed(): (Seen & { isUseful: boolean })[] {
    const { all, usable } = this.sum;
    return all.map((one) => ({ ...one, isUseful: one.state === 'clear' && usable.has(one.rest) }));
  }

  get isEnough(): boolean {
    return this.sum.isEnough;
  }

  /** The person may well be done, so what takes long can begin. It is not a reason to end the scan. */
  get mayEnd(): boolean {
    const { isEnough, turns, shown } = this.sum;
    return isEnough || (turns > 1 && shown >= PERHAPS_SHOWN);
  }

  /** Filming goes on after a pause. Whoever comes back needs time to find a side that is missing. */
  goOn(now: number): void {
    this.wentOnAt = now;
    this.lastWords = undefined;
  }

  /** Somebody films more for an earlier scan. Its pictures are added first, and then `cameBack` is called. */
  expectMore(): void {
    this.hasEndedBefore = true;
  }

  /** What was enough before is not what they came back for, so every side counts as new again. */
  cameBack(now: number): void {
    this.goOn(now);
    this.backAt = now;
    this.known = undefined;
  }

  /** Sides that somebody who came back still has to film. */
  private get toShow(): number {
    if (!this.hasEndedBefore) return 0;
    return this.backAt === undefined ? Infinity : Math.max(0, MORE - this.sum.newSince);
  }

  /**
   * The scan can end by itself: there is enough, people were told, and nothing
   * new came since. Call it all the time, because whoever is done may simply
   * hold still. Whoever moves may be about to show another side.
   */
  isOver(now: number): boolean {
    const { isEnough, isRound, latest, unclear, newAt, movedAt } = this.sum;
    if (!isEnough || !this.lastWords || this.isTooFew() || this.toShow) return false;
    if (unclear && now - latest!.now < BUSY) return false;
    const say = this.say(now);
    const patience = this.hasEndedBefore ? INVITED : this.flat ? PATIENCE : say === 'again' ? INVITED_AGAIN : INVITED;
    const told = now - this.lastWords.since;
    // After a whole round nothing has to be missing, but people may be on their way to the underside.
    const isStill = now - movedAt >= PATIENCE || (isRound && told >= 2 * INVITED);
    return isStill && now - Math.max(newAt, this.wentOnAt) >= PATIENCE && told >= patience;
  }

  /**
   * How much further apart than usual pictures have to be, so that the sides
   * that are missing, and half a round for the underside, fit in the pictures that are left.
   */
  private sparing(picturesLeft: number): number {
    const toFill = this.filled().filter((filled) => !filled).length + SECTORS / 2;
    return Math.max(1, Math.min(MOST_SPARING, (USUAL * toFill) / Math.max(1, picturesLeft)));
  }

  /** How the next picture should be taken. `waiting` pictures were taken and are not understood yet. */
  pace(picturesLeft: number, waiting = 0): Pace {
    const sparing = this.sparing(picturesLeft);
    return { sparing: this.sum.isCovered ? Math.max(COVERED_SPARING, sparing) : sparing, every: this.every(waiting) };
  }

  /** Whoever moves the phone films it that way. */
  private isTooFew(waiting = 0): boolean {
    const { resting, hasWalked } = this.sum;
    return resting !== undefined && !hasWalked && resting + waiting < REST_PICTURES;
  }

  /** Between two turns the phone often stays put, and then nothing else would cause a picture. Only then, because many pictures from one spot make it harder for the build to join the ways it lay. */
  private every(waiting: number): number {
    const { latest, unclear, resting, isKnownSide, isPhoneStill, hasWalked } = this.sum;
    if (latest?.state === 'touched') return !isPhoneStill ? Infinity : EVERY * Math.max(1, (unclear + waiting) / HAND_PICTURES) ** 2;
    if (resting === undefined || hasWalked) return Infinity;
    if (this.isTooFew(waiting)) return EVERY;
    return resting + waiting < REST_PICTURES + MORE_PICTURES && !isKnownSide ? MORE_EVERY : Infinity;
  }

  progress(now: number): Progress {
    const { isRound, knowsSides, wentBack, latest } = this.sum;
    const filled = this.filled();
    const isGuess = !isRound && (!knowsSides || wentBack);
    const here = latest?.state === 'clear' && knowsSides ? sectorOf(latest.side) : undefined;
    const names = ['front', 'left', 'back', 'right'] as const;
    const missing = this.toShow === Infinity || isGuess || this.flat ? [] : names.filter((_, k) => [-1, 0, 1].filter((d) => !filled[(k * 4 + d + SECTORS) % SECTORS]).length >= 2);
    return { filled, here, missing, isGuess, say: this.say(now) };
  }

  private say(now: number): Say {
    const { latest, unclearAt, unclear, isEnough, isRound, isShownAgain, isThin, isPhoneStill, turns, newAt } = this.sum;
    if (this.hasEndedBefore && (!latest || this.backAt === undefined || latest.now < this.backAt)) return 'more'; // Nothing came since.
    if (latest?.state === 'gone') return 'gone';
    if (unclear > 1 && now - unclearAt! >= COVERED && latest!.now > unclearAt!) return 'covered';
    if (unclear > 1 && isPhoneStill) return 'turning';
    if (this.toShow >= MORE) return 'more';
    if (this.isTooFew()) return 'hold';
    if (this.toShow) return 'more';
    if (isEnough) return this.flat ? 'reached' : isShownAgain ? 'again' : isRound ? 'enough' : turns ? 'last-side' : 'reached';
    if (isThin) return 'settle';
    if (this.flat) return 'flat';
    if (latest && now - Math.max(newAt, this.wentOnAt) >= STALE) return 'nothing-new';
    return !turns && this.filled().filter(Boolean).length < 4 ? 'start' : 'missing';
  }

  private filled(): boolean[] {
    const { knowsSides, isRound, located, shown } = this.sum;
    if (knowsSides || isRound) return located;
    const count = Math.min(SECTORS, Math.floor((shown / ALL_SHOWN) * SECTORS));
    return located.map((_, i) => i < count);
  }

  private get sum(): Sum {
    return (this.known ??= this.addUp(this.rests.sort()));
  }

  private addUp(all: Seen[]): Sum {
    const usable = usableRests(all);
    const [low, high] = [new End(-1), new End(1)];
    const sides = new Map<number, Sides>();
    let stood: Seen | undefined;
    /** Height and side of every view since the object was last laid down differently. */
    let views = noHeights();
    let [again, isEnough, isShownAgain, wentBack] = [0, false, false, false];
    let [unclearAt, unclear, turns]: [number | undefined, number, number] = [undefined, 0, 0];
    let [newAt, movedAt] = [all[0]?.now ?? 0, all[0]?.now ?? 0];
    let newSince = 0;
    let isBack = false;
    let before: Seen | undefined;
    const counts = new Map<number, number>();
    let [restAt, wentAway, isCovered, isKnownSide, cameWalking] = [0, 0, false, false, false];
    for (const one of all) {
      if (!isBack && this.backAt !== undefined && one.now >= this.backAt) [isBack, views, unclearAt, unclear] = [true, noHeights(), undefined, 0];
      if (one.state !== 'clear') {
        unclearAt ??= one.now;
        unclear++;
        if (before) wentAway = Math.max(wentAway, Math.abs(one.side - before.side));
        continue;
      }
      [unclearAt, unclear, wentAway] = [undefined, 0, 0];
      const isTurned = before !== undefined && one.lay !== before.lay;
      if (isTurned) turns++;
      stood ??= one;
      let wentOn = false;
      if (isTurned || Math.hypot(one.side - stood.side, one.down - stood.down) >= MOVED) {
        wentOn = one.now - movedAt >= BREAK;
        [stood, movedAt] = [one, one.now];
      }
      if (one.rest !== before?.rest) {
        [restAt, isKnownSide] = [one.now, sides.has(one.lay)];
        cameWalking = before !== undefined && Math.hypot(turnTo(one.heading, before.heading), one.down - before.down) >= MOVED;
      }
      counts.set(one.rest, (counts.get(one.rest) ?? 0) + 1);
      if (isEnough && (isTurned || wentOn)) [views, isShownAgain] = [noHeights(), true];
      const lay = sides.get(one.lay) ?? new Sides();
      sides.set(one.lay, lay);
      const isMissing = lay.add(one, usable.has(one.rest));
      isCovered = lay.countEarlier(one) >= COVERED_BY;
      if (isNewAt(views[sectorOf(one.side) + SECTORS * one.lay] ??= [], one.down)) {
        newAt = one.now;
        if (isBack) newSince++;
      }
      if (!turns) {
        low.add(one.side);
        high.add(one.side);
        wentBack ||= (low.at < -AT_END && one.side - low.at >= WENT_BACK) || (high.at > AT_END && high.at - one.side >= WENT_BACK);
        again = isMissing ? 0 : again + Math.abs(one.side - (before?.side ?? one.side));
      }
      const arc = high.at - low.at;
      isEnough ||= [...sides.values()].some((lay) => lay.isRound) || (turns ? shownBy(sides) >= ALL_SHOWN
        : ((this.flat && arc >= FLAT_ARC) || (low.isEnd() && high.isEnd() && arc >= LEAST_ARC && again >= Math.min(arc, MOST_AGAIN))));
      before = one;
    }
    const filmed = [...sides.values()];
    const knowsSides = !this.blind && filmed.filter((lay) => lay.views.length > 2).length <= 1;
    const largest = filmed.reduce((a, b) => (b.views.length > a.views.length ? b : a), new Sides());
    return {
      all, usable, latest: all.at(-1), unclearAt, unclear, turns, newAt, movedAt, newSince, isEnough, isShownAgain, wentBack, knowsSides,
      isPhoneStill: wentAway < MOVED, hasWalked: cameWalking || movedAt > restAt, isCovered: isCovered && !unclear, isKnownSide,
      resting: before && before.rest !== all.find(({ state }) => state === 'clear')!.rest ? counts.get(before.rest) : undefined,
      isThin: turns > 0 && before !== undefined && !usable.has(before.rest),
      located: largest.seen, shown: shownBy(sides), isRound: filmed.some((lay) => lay.isRound) && !this.blind,
    };
  }
}

/** What was filmed while the object lay one way. */
class Sides {
  readonly seen = Array.from({ length: SECTORS }, () => false);
  /** Those that the build can use. */
  private readonly useful: number[] = [];
  readonly views: Seen[] = [];

  /** Whether nobody had seen this side yet. */
  add(one: Seen, isUseful: boolean): boolean {
    const { side } = one;
    const isMissing = !this.seen[sectorOf(side)];
    this.seen[sectorOf(side)] = true;
    this.views.push(one);
    if (isUseful) this.useful.push(side);
    return isMissing;
  }

  /** Pictures from about the same direction and height, taken on an earlier pass. */
  countEarlier({ side, down, now }: Seen): number {
    return this.views.filter((old) => now - old.now >= EARLIER && Math.abs(turnTo(old.side, side)) < AROUND && Math.abs(old.down - down) < OTHER_HEIGHT).length;
  }

  get isRound(): boolean {
    const filled = this.useful.reduce((all, side) => all.with(sectorOf(side), true), this.seen.map(() => false));
    return !filled.some((is, i) => !is && !filled[(i + 1) % SECTORS]);
  }

  /** Degrees, all gaps left out that one look more could fill. */
  get shown(): number {
    if (!this.useful.length) return 0;
    const sorted = [...new Set(this.useful.map((side) => ((side % 360) + 360) % 360))].sort((a, b) => a - b);
    const unseen = sorted.reduce((sum, side, i) => sum + Math.max(0, (sorted[i + 1] ?? sorted[0] + 360) - side - ONE_LOOK), 0);
    return Math.max(ONE_LOOK, 360 - unseen - ONE_LOOK);
  }
}

const shownBy = (sides: Map<number, Sides>) => [...sides.values()].reduce((sum, lay) => sum + lay.shown, 0);

/** The build can only use a rest with enough clear pictures, from different places. */
function usableRests(all: Seen[]): Set<number> {
  const rests = new Map<number, number[]>();
  for (const { state, rest, side } of all) if (state === 'clear') rests.set(rest, [...(rests.get(rest) ?? []), side]);
  return new Set([...rests].filter(([, sides]) => sides.length >= REST_PICTURES && Math.max(...sides) - Math.min(...sides) >= REST_ARC).map(([rest]) => rest));
}

/** The outermost side in one direction. The first picture's side is only an end once the person went back there and left it again. */
class End {
  at = 0;
  private left = 0;
  private isThere = true;

  constructor(private readonly direction: 1 | -1) {}

  add(side: number): void {
    const beyond = (side - this.at) * this.direction;
    if (beyond > 0) {
      this.at = side;
      if (beyond > 5) this.left = 0;
    }
    if (beyond >= -AT_END) this.isThere = true;
    else if (beyond <= -TURNED_BACK && this.isThere) {
      this.isThere = false;
      this.left++;
    }
  }

  isEnd(): boolean {
    return this.left >= (Math.abs(this.at) >= AT_END ? 1 : 2);
  }
}

const noHeights = (): number[][] => [];

/** Whether nobody looked from this high yet. From now on somebody has. */
function isNewAt(heights: number[], down: number): boolean {
  if (heights.some((h) => Math.abs(h - down) < OTHER_HEIGHT)) return false;
  heights.push(down);
  return true;
}

const sectorOf = (side: number) => ((Math.round(side / SECTOR) % SECTORS) + SECTORS) % SECTORS;
