// Decides what is still missing and when there is enough. It goes by the sides
// of the object that were filmed, so it makes no difference whether the person
// walked or turned the object, and moving the phone without seeing a new side
// counts for nothing.

import type { Look } from './sides';

export const SECTORS = 16;
const SECTOR = 360 / SECTORS;
/** A side filmed from this many degrees higher or lower is worth having too. */
const OTHER_HEIGHT = 12;
/** Milliseconds without anything new, once there is enough. */
const PATIENCE = 6000;
/** While the page invites people to show more: to turn the object again, or to lay it on its side. They read that first. In the test films it then takes up to 7 seconds, which is a guess at what people need. */
const INVITED = 9000;
/** While a hand or something else is in the way, because something new may be coming, and while it is doubtful that there is enough. */
const LONG_PATIENCE = 15_000;
/** Whoever holds still for this long and then goes on, though there was enough, wants to show more. */
const BREAK = 4000;
/** Hands shake by less than this many degrees. */
const MOVED = 10;
/** Whoever goes on over sides from before has seen enough after this many degrees. More when it is not certain that every side was seen. */
const [WALKED_ON, WALKED_ON_UNSURE] = [120, 300];
/** Without anything new for this long, the page says so. */
const STALE = 5000;
/** Whoever goes back this many degrees from the outermost side seems to have no way further. */
const TURNED_BACK = 25;
const AT_END = 10;
/** Of something that shows only part of itself, at least this many degrees have to be filmed. */
const LEAST_ARC = 45;
/** The whole of it is gone over again before the scan ends, but never more than this. */
const MOST_AGAIN = 120;
/** A flat thing on a wall is well filmed from this many degrees. */
const FLAT_ARC = 50;
/** One look at the object shows this many degrees of it well enough. */
const ONE_LOOK = 45;
/** The looks and the outlines tell of the same turn at different moments, but within so many milliseconds. */
const SAME_TURN = 2000;
/** Seen from this many degrees, no side is more than 45 degrees away from the closest picture. */
const ALL_SHOWN = 270;
/** Turned at least twice and seen from this many degrees, it may have been all the person wants to show. */
const PERHAPS_SHOWN = 180;
/** After going back this many degrees, nobody can say which sides are missing. Perhaps there is no way further, or the object was turned out of sight. */
const WENT_BACK = 60;
/** Nearer to the edge of the picture than this, part of the object is outside. */
const EDGE = 0.06;

/** Whoever comes back to a scan that had ended wants to show something. Before so many sides were filmed since, only they can end it. */
const MORE = 4;

/** Pictures that a sector usually takes. */
const USUAL = 4;
/** Even further apart, 18 degrees, and the solver may lose its way. */
const MOST_SPARING = 3;

/** 'more' is for somebody who came back to a scan that had ended. */
export type Say = 'more' | 'start' | 'flat' | 'missing' | 'nothing-new' | 'perhaps-done' | 'hand' | 'gone' | 'last-side' | 'enough' | 'again';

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

export class Coverage {
  /** Per side, how far the camera looked down on it. */
  private readonly heights = noHeights();
  /** The same since the object was laid down differently, or may have been, because then every side of it is new again. */
  private sinceLaid = this.heights;
  /**
   * The sides filmed between one turn of unknown size and the next. How these
   * parts lie to each other is not known, but people turn an object to show
   * another side. So together they say how much was shown.
   */
  private readonly parts: { low: number; high: number }[] = [];
  /** When the last part began. */
  private turnedAt = -Infinity;
  private latest: Look | undefined;
  private newAt = 0;
  private enoughAt: number | undefined;
  /** The last side that the phone moved on from, and when it did. */
  private stood: { side: number; down: number } | undefined;
  private movedAt = 0;
  /** Since when a hand is on the object, by the outlines, and whether one was since the last side. */
  private handAt: number | undefined;
  private hadHand = false;
  /** Outlines tell about hands. */
  private knowsHands = false;
  /** Since when the object cannot be made out. */
  private unsureAt: number | undefined;
  private unsureInARow = 0;
  private stand = 0;
  private full = false;
  /** All the way round, and that is certain whatever happens to the object afterwards. */
  private surelyFull = false;
  private readonly low = new End(-1);
  private readonly high = new End(1);
  /** Degrees gone over since the last side that was missing, and since anything new at all. */
  private again = 0;
  private idle = 0;
  private flat = false;
  private wentBack = false;
  private blind = false;
  /** Sides that somebody who came back still has to film. No number is enough until all earlier pictures were added again. */
  private toShow = 0;
  private hasEndedBefore = false;

  /** Call for every picture, in order. `now` is when it was understood, in milliseconds. */
  add(look: Look, now: number): void {
    const before = this.latest;
    this.latest = look;
    if (!before) this.newAt = this.movedAt = now;
    const visible = isVisible(look);
    if (look.unsure || !visible) {
      this.unsureAt ??= now;
      if (look.unsure) this.unsureInARow++;
      return;
    }
    const touched = this.unsureInARow >= 2 || (this.hadHand && this.handAt === undefined);
    if (touched) this.hadHand = false;
    this.unsureInARow = 0;
    this.unsureAt = undefined;
    this.flat = look.flat;
    this.blind ||= !!look.blind;
    const { side, down } = look;
    const wentOn = this.moveOn(look, now);
    // A plain thing looks the same from another side, or when it lies on its side. Whoever had a hand on it probably did something.
    this.addToPart(side, look.guessed || touched, look.guessed, now);
    const other = touched || look.guessed || (look.stand > this.stand && !look.known);
    if (other || (this.isEnough && wentOn)) this.sinceLaid = noHeights();
    this.stand = look.stand;
    const isMissing = !this.heights[sectorOf(side)].length;
    const isNew = isNewAt(this.sinceLaid[sectorOf(side)], down);
    if (this.sinceLaid !== this.heights) isNewAt(this.heights[sectorOf(side)], down);
    this.low.add(side);
    this.high.add(side);
    this.wentBack ||= (this.low.at < -AT_END && side - this.low.at >= WENT_BACK) || (this.high.at > AT_END && this.high.at - side >= WENT_BACK);
    const went = Math.abs(side - (before?.side ?? side));
    this.again = isMissing ? 0 : this.again + went;
    this.idle = isNew ? 0 : this.idle + went;
    if (isNew) {
      this.newAt = now;
      this.toShow = Math.max(0, this.toShow - 1);
    }
    this.full ||= look.round || !this.located().some((filled, i, all) => !filled && !all[(i + 1) % SECTORS]);
    this.surelyFull ||= look.round || (this.full && this.knowsSides);
    this.enoughAt = this.enough() ? this.enoughAt ?? now : undefined;
  }

  private addToPart(side: number, turned: boolean, guessed: boolean, now: number): void {
    if (!this.parts.length || (turned && now - this.turnedAt >= SAME_TURN)) this.parts.push({ low: side, high: side });
    // The part began at a hand, and now it shows how things lie.
    else if (guessed) this.parts[this.parts.length - 1] = { low: side, high: side };
    if (turned) this.turnedAt = now;
    const part = this.parts.at(-1)!;
    part.low = Math.min(part.low, side);
    part.high = Math.max(part.high, side);
  }

  /** What an outline says about hands, a moment after its picture. */
  handSeen(isThere: boolean, now: number): void {
    this.knowsHands = true;
    this.hadHand ||= isThere;
    this.handAt = isThere ? this.handAt ?? now : undefined;
  }

  /** There will be no more outlines. */
  noMoreHands(): void {
    this.knowsHands = false;
    this.handAt = undefined;
  }

  get isEnough(): boolean {
    return this.enoughAt !== undefined;
  }

  /** Whether the phone goes on after it was held still for a while. */
  private moveOn({ side, down }: Look, now: number): boolean {
    this.stood ??= { side, down };
    if (Math.hypot(side - this.stood.side, down - this.stood.down) < MOVED) return false;
    const still = now - this.movedAt;
    this.stood = { side, down };
    this.movedAt = now;
    return still >= BREAK;
  }

  private get isSure(): boolean {
    return this.flat || this.surelyFull;
  }

  /** The scan may end when nothing new comes. */
  get mayEnd(): boolean {
    return this.isEnough || this.isPerhapsDone;
  }

  private get isPerhapsDone(): boolean {
    return this.parts.length > 2 && this.shown >= PERHAPS_SHOWN;
  }

  /** Since when a hand is there, or the object cannot be made out. */
  private get busyAt(): number | undefined {
    return this.handAt ?? this.unsureAt;
  }

  /** Every side that was filmed is known by its place. */
  private get knowsSides(): boolean {
    return this.parts.length <= 1 && !this.blind;
  }

  /** Filming goes on after a pause. Whoever comes back needs time to find a side that is missing. */
  goOn(now: number): void {
    this.newAt = this.movedAt = now;
    if (this.unsureAt !== undefined) this.unsureAt = now;
    if (this.handAt !== undefined) this.handAt = now;
  }

  /** Somebody films more for an earlier scan. Its pictures are added first, and then `cameBack` is called. */
  expectMore(): void {
    this.hasEndedBefore = true;
    this.toShow = Infinity;
  }

  /** What was enough before is not what they came back for, so every side counts as new again. */
  cameBack(now: number): void {
    this.handAt = this.unsureAt = undefined;
    this.goOn(now);
    this.toShow = MORE;
    this.sinceLaid = noHeights();
    this.idle = 0;
  }

  /**
   * The scan can end by itself. Call it all the time, because whoever is done
   * may simply hold still. As long as somebody moves and it is not certain that
   * every side was seen, something new may be coming.
   */
  isOver(now: number): boolean {
    if (this.toShow) return false;
    if (this.enoughAt === undefined) return this.isPerhapsDone && this.busyAt === undefined && now - Math.max(this.newAt, this.movedAt) >= LONG_PATIENCE;
    const since = Math.max(this.newAt, this.enoughAt);
    if (this.busyAt !== undefined) return now - Math.max(since, this.busyAt) >= LONG_PATIENCE;
    if (this.idle >= (this.isSure ? WALKED_ON : WALKED_ON_UNSURE) && now - since >= PATIENCE) return true;
    const invites = !this.flat && this.say(now) !== 'again';
    return now - Math.max(since, this.movedAt) >= (this.hasEndedBefore ? LONG_PATIENCE : invites ? INVITED : PATIENCE);
  }

  /**
   * How much further apart than usual pictures have to be, so that the sides
   * that are missing, and half a round for the underside, fit in the pictures that are left.
   */
  sparing(picturesLeft: number): number {
    const toFill = this.filled().filter((filled) => !filled).length + SECTORS / 2;
    return Math.max(1, Math.min(MOST_SPARING, (USUAL * toFill) / Math.max(1, picturesLeft)));
  }

  progress(now: number): Progress {
    const filled = this.filled();
    const isGuess = !this.surelyFull && (!this.knowsSides || this.wentBack);
    const here = this.latest && this.unsureAt === undefined && this.knowsSides ? sectorOf(this.latest.side) : undefined;
    const names = ['front', 'left', 'back', 'right'] as const;
    const missing = this.toShow === Infinity || isGuess || this.flat ? [] : names.filter((_, k) => [-1, 0, 1].filter((d) => !filled[(k * 4 + d + SECTORS) % SECTORS]).length >= 2);
    return { filled, here, missing, isGuess, say: this.say(now) };
  }

  private say(now: number): Say {
    if (this.latest && !isVisible(this.latest) && this.unsureAt !== undefined) return 'gone';
    const handAt = this.knowsHands ? this.handAt : this.unsureAt;
    if (handAt !== undefined && now - handAt >= STALE) return 'hand';
    if (this.toShow) return 'more';
    if (this.isEnough && this.sinceLaid !== this.heights && this.isSure && !this.flat) return 'again';
    if (this.isEnough) return this.isSure && !this.flat ? 'enough' : 'last-side';
    if (this.flat) return 'flat';
    if (this.latest && now - this.newAt >= STALE) return this.isPerhapsDone ? 'perhaps-done' : 'nothing-new';
    return this.filled().filter(Boolean).length < 4 ? 'start' : 'missing';
  }

  private enough(): boolean {
    if (this.full) return true;
    const arc = this.high.at - this.low.at;
    if (this.flat && arc >= FLAT_ARC) return true;
    if (this.parts.length > 1) return this.shown >= ALL_SHOWN;
    return this.low.isEnd() && this.high.isEnd() && arc >= LEAST_ARC && this.again >= Math.min(arc, MOST_AGAIN);
  }

  /** Degrees of the object that were shown, unless somebody turned it back. */
  private get shown(): number {
    return this.parts.reduce((sum, { low, high }) => sum + Math.max(ONE_LOOK, high - low), 0);
  }

  private located(): boolean[] {
    return this.heights.map((h) => h.length > 0);
  }

  private filled(): boolean[] {
    if (this.knowsSides || this.surelyFull) return this.located();
    const count = Math.max(this.located().filter(Boolean).length, Math.min(SECTORS, Math.round((this.shown / ALL_SHOWN) * SECTORS)));
    // Grows on in the direction in which the person began.
    const way = this.high.at >= -this.low.at ? 1 : -1;
    return this.heights.map((_, i) => ((way * i + SECTORS) % SECTORS) < count);
  }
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

const noHeights = (): number[][] => Array.from({ length: SECTORS }, () => []);

/** Whether nobody looked from this high yet. From now on somebody has. */
function isNewAt(heights: number[], down: number): boolean {
  if (heights.some((h) => Math.abs(h - down) < OTHER_HEIGHT)) return false;
  heights.push(down);
  return true;
}

const sectorOf = (side: number) => ((Math.round(side / SECTOR) % SECTORS) + SECTORS) % SECTORS;
const isVisible = ({ place: { x, y } }: Look) => x > EDGE && y > EDGE && x < 1 - EDGE && y < 1 - EDGE;
