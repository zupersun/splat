// Whether the object is in the live picture. Its colours tell that for every
// picture. Where they cannot, the outline model is asked, with a picture that is
// kept for it, because a phone that is held still takes none by itself.

/** 'looking' until the first answer. */
export type Sight = 'looking' | 'seen' | 'gone';

/** Milliseconds that the object has to be missing. */
const MISSING = 900;
/** And so many answers of the model without it, one after the other. One may be odd. */
const SURE = 2;
/** Milliseconds without its colours until the model is asked, and from one time to the next. */
const ASK_AFTER = 400;
/** The same once the model was sure. Whoever moves the phone takes pictures anyway. */
const ASK_AGAIN = 2000;
/** Pictures that are kept only to ask. The build has room for few. */
const MOST_ASKED = 12;
/** Milliseconds without any answer until it is taken to be there, or somebody might wait forever. */
const PATIENCE = 5000;

export class InSight {
  private now: Sight | undefined;
  /** Since when its colours have been missing, and when it was last asked. */
  private missingSince: number | undefined;
  private askedAt = -Infinity;
  private startedAt = 0;
  private asked = 0;
  private without = 0;
  /** The model saw it since its colours went missing. */
  private isConfirmed = false;

  constructor(private readonly tell: (sight: Sight) => void) {}

  /** Nobody knows where the phone points, when filming begins and after a pause. */
  restart(now: number): void {
    [this.missingSince, this.without, this.isConfirmed, this.askedAt, this.startedAt] = [undefined, 0, false, -Infinity, now];
    this.become('looking');
  }

  /** What the model says about a picture just taken. */
  answered(isThere: boolean): void {
    this.isConfirmed = isThere;
    if (isThere) this.isThere();
    else this.without++;
  }

  /** There is no model to ask. */
  isThere(): void {
    [this.missingSince, this.without] = [undefined, 0];
    this.become('seen');
  }

  /**
   * Call for every live picture. `found` is whether its colours are there, and
   * `waits` whether the model has pictures left to answer for. True when a
   * picture has to be kept to ask it.
   */
  look({ found, waits, mayAsk, now }: { found: boolean; waits: boolean; mayAsk: boolean; now: number }): boolean {
    if (found) {
      this.isConfirmed = false;
      this.isThere();
      return false;
    }
    this.missingSince ??= now;
    if (this.now === 'looking' && now - this.startedAt >= PATIENCE && !this.without) this.become('seen');
    if (this.without >= SURE && now - this.missingSince >= MISSING) this.become('gone');
    const since = Math.max(this.missingSince, this.askedAt);
    if (!mayAsk || waits || this.asked >= MOST_ASKED || now - since < (this.now === 'gone' || this.isConfirmed ? ASK_AGAIN : ASK_AFTER)) return false;
    this.askedAt = now;
    this.asked++;
    return true;
  }

  private become(sight: Sight): void {
    if (sight === this.now) return;
    this.now = sight;
    this.tell(sight);
  }
}
