// Sorts the pictures of a scan by how the object lay. As long as it looks the
// way it did from about the same place, nobody touched it, and the phone's own
// direction tells which side is in view. When it suddenly looks different, it
// is being turned or covered. Once it looks the same from picture to picture
// again, it was put down, and may show a side from before.

import { alike, type Portrait } from './portrait';
import { turnTo, type Look } from './sides';

interface Taken {
  picture: number;
  look: Look;
  /** When it was understood, in milliseconds. */
  now: number;
  /** How sharp the picture is, if known. */
  focus?: number;
}

export interface Seen {
  picture: number;
  now: number;
  /** `touched`: something moves or covers the object. `gone`: it is not in the picture. Neither counts as filmed. */
  state: 'clear' | 'touched' | 'gone';
  /** The side that faces the camera, in degrees. Comparable only between pictures with the same `lay`. */
  side: number;
  /** Where the phone was, whatever the object did. */
  heading: number;
  down: number;
  /** Which of the ways the object lay. Turned back to a side from before, it lies as it did then. */
  lay: number;
  /** Pictures with the same number show it exactly where it lay. */
  rest: number;
}

/** One picture's word that two ways of lying are the same, but for a turn. */
interface Hint {
  of: number;
  is: number;
  by: number;
}

interface Placed extends Seen {
  /** What to add to the heading to get the side. */
  offset: number;
}

/** From cameras further apart than this, the object looks different anyway. */
const COMPARABLE = 16;
/** Every degree between two cameras makes the object look this much less alike. */
const PER_DEGREE = 0.018;
/** How alike it usually looks, until this scan has told, and how many pairs of pictures that takes. */
const USUAL = 0.95;
const ENOUGH_PAIRS = 4;
/** Pictures are taken from different places when these are at least this many degrees apart. */
const MOVING = 3;
/** Usual is what all but the most alike quarter of the pairs stay below. A lower share would count the pictures with a hand in. */
const USUAL_SHARE = 0.75;
/** Something with a lot on it looks at least this much alike. Less, and it was a hand most of the time. */
const LEAST_USUAL = 0.7;
/** This much less alike than usual, and it was touched. */
const DIFFERENT = 0.12;
/** More is needed for every degree between the cameras when the landmarks say that it stayed, or at least nothing against it. Something with a lot on it changes quickly while people walk. */
const STAYED = 0.03;
const NOTHING_ELSE = 0.01;
/** This close to usual, it is a side from before. */
const SAME = 0.05;
/** Looking down this many degrees more or less, it is hard to recognise. */
const OTHER_HEIGHT = 12;
/** Two pictures have to say the same about how far it was turned, give or take this many degrees. One may look like another side by chance. */
const AGREE = 15;
/** Two sides that are further apart than this should not look the same. */
const ELSEWHERE = 30;
/** A picture with less than this share of the usual sharpness of the ones just before was taken while the phone swung round. What it shows looks different for that alone. */
const SMEARED = 0.65;
const JUST_BEFORE = 8;
/** An older picture is as good to compare with when it is at most this much further away. It shows slow turning better. */
const AS_GOOD = 2;

export class Rests {
  private readonly taken: Taken[] = [];
  /** By picture. Null when the object is not in it. */
  private readonly portraits = new Map<number, Portrait | null>();
  private readonly compared = new Map<number, number>();

  /** Pictures come in filming order, though some may be left out. */
  add(picture: number, look: Look, now: number, focus?: number): void {
    this.taken.push({ picture, look, now, focus });
  }

  /** What the outline of a picture shows. It may come before or after the picture is added. */
  outlined(picture: number, portrait: Portrait | null): void {
    this.portraits.set(picture, portrait);
  }

  /** All pictures so far. A later outline may change what is said about earlier ones. */
  sort(): Seen[] {
    const usual = this.usual();
    const seen: Placed[] = [];
    const hints: Hint[] = [];
    /** Clear pictures since the object was put down. */
    let resting: number[] = [];
    let [lays, rests, rest] = [0, 0, 0];
    const place = (i: number, state: Seen['state'], offset: number, lay: number) => {
      const { look: { heading, down }, now, picture } = this.taken[i];
      seen[i] = { picture, now, state, side: heading + offset, heading, down, lay, rest, offset };
      if (state === 'clear') resting.push(i);
    };
    const putDown = (i: number) => {
      const old = this.sideFromBefore(i, seen, usual);
      resting = [];
      rests++;
      rest = old?.rest ?? rests;
      place(i, 'clear', old?.offset ?? offsetOf(this.taken[i].look), old?.lay ?? lays++);
    };
    this.taken.forEach(({ look }, i) => {
      const portrait = this.portrait(i);
      const last = seen[resting.at(-1)!] ?? { offset: offsetOf(look), lay: 0 };
      if (portrait === null || (!portrait && !isVisible(look))) return place(i, 'gone', last.offset, last.lay);
      if (!lays) {
        lays = 1;
        return place(i, 'clear', last.offset, 0);
      }
      const before = this.taken[i - 1].look;
      const wasTouched = seen[i - 1].state === 'touched';
      const isSame = this.looksAsBefore(i, resting, usual, this.slack(i, !wasTouched));
      if (isSame) place(i, 'clear', last.offset, last.lay);
      else if ((isSame === false || (portrait && look.unsure)) && wasTouched && this.isAsUsual(i, i - 1, usual)) {
        putDown(i - 1);
        const { offset, lay } = seen[i - 1];
        place(i, 'clear', offset, lay);
      } else if (isSame === undefined && portrait && look.unsure && look.zero !== before.zero) putDown(i);
      else if (isSame === false || look.unsure) place(i, 'touched', last.offset, last.lay);
      else if (look.guessed || (portrait && wasTouched)) putDown(i);
      // The guide knows where it is, also after a pause.
      else place(i, 'clear', last.offset + offsetOf(look) - offsetOf(before), last.lay);
      if (seen[i].state === 'clear') this.recognise(i, seen, hints, usual);
      ({ rest } = seen[i]);
    });
    return seen;
  }

  /** How alike two pictures in a row are while nothing happens to the object, as if the phone stood still. */
  private usual(): number {
    const pairs = this.taken.flatMap((_, i) => {
      const likeness = i ? this.fromOnePlace(i, i - 1) : undefined;
      return likeness === undefined ? [] : [{ likeness, isMoving: this.degrees(i, i - 1) >= MOVING }];
    });
    // A phone that really stands still takes nearly the same picture again, which says nothing about walking.
    const moving = pairs.filter(({ isMoving }) => isMoving);
    const all = (moving.length < ENOUGH_PAIRS ? pairs : moving).map(({ likeness }) => likeness).sort((a, b) => a - b);
    return all.length < ENOUGH_PAIRS ? USUAL : Math.max(LEAST_USUAL, all[Math.floor(all.length * USUAL_SHARE)]);
  }

  /** How much less alike per degree it may be, going by the landmarks. They compare with the picture just before. */
  private slack(i: number, wasClear: boolean): number {
    const { stayed, unsure } = this.taken[i].look;
    return stayed && wasClear ? STAYED : unsure ? 0 : NOTHING_ELSE;
  }

  /** Undefined when no picture from about here can tell. */
  private looksAsBefore(i: number, resting: number[], usual: number, slack: number): boolean | undefined {
    const near = resting.filter((j) => this.portrait(j) && this.degrees(i, j) <= COMPARABLE);
    if (!this.portrait(i) || !near.length) return undefined;
    const nearest = Math.min(...near.map((j) => this.degrees(i, j)));
    return this.isAsUsual(i, near.find((j) => this.degrees(i, j) <= nearest + AS_GOOD)!, usual, slack);
  }

  private isAsUsual(i: number, j: number, usual: number, slack = 0): boolean {
    const likeness = this.fromOnePlace(i, j);
    return likeness !== undefined && likeness >= usual - DIFFERENT - slack * this.degrees(i, j);
  }

  /** The way the object lay when it looked the same from the same place. */
  private sideFromBefore(i: number, seen: Placed[], usual: number): Placed | undefined {
    let best: { likeness: number; old: Placed } | undefined;
    seen.forEach((old, j) => {
      if (j >= i || old.state !== 'clear' || this.degrees(i, j) > COMPARABLE / 2) return;
      const likeness = this.fromOnePlace(i, j) ?? 0;
      if (likeness >= usual - SAME && likeness > (best?.likeness ?? 0)) best = { likeness, old };
    });
    return best?.old;
  }

  /** After a turn, the phone may come to a side that was filmed when the object lay differently. Then it is known how far it was turned, and both are one. */
  private recognise(i: number, seen: Placed[], hints: Hint[], usual: number): void {
    const { lay } = seen[i];
    let best: { likeness: number; old: Placed } | undefined;
    seen.forEach((old, j) => {
      if (old.state !== 'clear' || old.lay === lay || Math.abs(old.down - seen[i].down) > OTHER_HEIGHT) return;
      const likeness = this.likeness(i, j) ?? 0;
      if (likeness >= usual - SAME && likeness > (best?.likeness ?? 0)) best = { likeness, old };
    });
    if (!best) return;
    const { old } = best;
    // A mug looks the same from half of all sides, so that says nothing.
    if (seen.some((other, j) => other.state === 'clear' && other.lay === old.lay && Math.abs(turnTo(other.side, old.side)) > ELSEWHERE && (this.likeness(i, j) ?? 0) >= usual - SAME)) return;
    const isMoved = Math.abs(turnTo(old.side, seen[i].side)) >= AGREE;
    const hint: Hint = { of: lay, is: old.lay, by: old.side - seen[i].side };
    if (hints.some((other) => other.of === hint.of && other.is === hint.is && Math.abs(turnTo(other.by, hint.by)) < AGREE)) {
      for (const one of seen) if (one.lay === lay) Object.assign(one, { lay: old.lay, offset: one.offset + hint.by, side: one.side + hint.by, ...(!isMoved && { rest: old.rest }) });
    } else hints.push(hint);
  }

  /** Undefined until its outline is there, and when that says nothing. */
  private portrait(i: number): Portrait | null | undefined {
    return this.isSmeared(i) ? undefined : this.portraits.get(this.taken[i].picture);
  }

  private isSmeared(i: number): boolean {
    const { focus } = this.taken[i];
    const before = this.taken.slice(Math.max(0, i - JUST_BEFORE), i).flatMap((one) => one.focus ?? []).sort((a, b) => a - b);
    return focus !== undefined && before.length > 0 && focus < SMEARED * before[before.length >> 1];
  }

  /** Undefined without outlines. */
  private likeness(i: number, j: number): number | undefined {
    const [a, b] = [this.portrait(i), this.portrait(j)];
    if (!a || !b) return undefined;
    const key = i * 1000 + j;
    let found = this.compared.get(key);
    if (found === undefined) this.compared.set(key, (found = alike(a, b)));
    return found;
  }

  /** The same, as if both had been taken from one place. */
  private fromOnePlace(i: number, j: number): number | undefined {
    const [likeness, degrees] = [this.likeness(i, j), this.degrees(i, j)];
    return likeness === undefined || degrees > COMPARABLE ? undefined : Math.min(1, likeness + PER_DEGREE * degrees);
  }

  /** Between the places from which two pictures were taken. */
  private degrees(i: number, j: number): number {
    const [a, b] = [this.taken[i].look, this.taken[j].look];
    return a.zero === b.zero ? Math.hypot(turnTo(a.heading, b.heading), a.down - b.down) : Infinity;
  }
}

/** Nearer to the edge of the picture than this, part of the object is outside. */
const EDGE = 0.06;
const isVisible = ({ place: { x, y } }: Look) => x > EDGE && y > EDGE && x < 1 - EDGE && y < 1 - EDGE;
const offsetOf = ({ side, heading }: Look) => side - heading;
