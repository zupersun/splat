import { OtherShape } from './camera';
import { SECTORS, type Progress, type Say } from './coverage';
import type { Missing } from '../build/missing';
import type { Doubt } from './doubt';
import type { Sight } from './sight';
import { isInApp } from '../device/outside';
import { MAX_FRAMES, MIN_FRAMES } from './limits';

export type Hint = 'good' | 'slower' | 'dark' | 'plain';

export interface HintInput {
  brightness: number;
  texturedFraction: number;
  /** Frame widths per second. */
  speed: number;
}

// First guesses, to be tuned on a real iPhone.
const TOO_DARK = 0.12;
const TOO_PLAIN = 0.3;
/** No pictures are kept above it. At 0.6, real films lost up to a third of theirs. At 1.2 they lose three at most (2026-12-28). */
const TOO_FAST = 1.2;

export function chooseHint(input: HintInput): Hint {
  if (input.brightness < TOO_DARK) return 'dark';
  if (input.texturedFraction < TOO_PLAIN) return 'plain';
  if (input.speed > TOO_FAST) return 'slower';
  return 'good';
}

/** What a build lacked. 'object' when nothing came of it. */
export type Lack = NonNullable<Missing> | 'object';

/** What the screen shows while filming. */
export type Guidance = 'move' | 'flip' | 'done' | 'slow' | 'lost' | 'dark' | 'near' | 'close';

/** One short instruction at a time, and nothing at all once everything is there. */
export const GUIDE_TEXT: Record<Guidance, { title?: string; more?: string }> = {
  move: { title: 'Move slowly around your object' },
  flip: { title: 'Flip it over to scan the bottom' },
  done: {},
  slow: { title: 'Slow down' },
  lost: { title: 'Object out of view' },
  dark: { title: 'More light needed', more: 'Turn on a lamp or move near a window' },
  near: { title: 'Move back a little' },
  /** The object does not fit in the picture. */
  close: { title: 'Move back a little' },
};
/** A blurred picture says that nothing is captured right now. */
export const isBlurred = (guidance: Guidance): boolean => guidance === 'slow' || guidance === 'lost' || guidance === 'close';
/** Something to put right first. */
export const isTrouble = (guidance: Guidance): boolean => isBlurred(guidance) || guidance === 'dark' || guidance === 'near';

export interface Moment {
  hint: Hint;
  doubt: Doubt | null;
  /** Whether the object is in the picture right now. */
  sight?: Sight;
  say: Say;
  canFinish: boolean;
  /** Done is there. */
  isOver?: boolean;
  /** The second round has begun, so nobody has to flip it any more. */
  wasFlipped?: boolean;
  /** What the last build lacked, for somebody who came back to film more. */
  lack?: Lack;
}

/** After there was enough, the object was turned, or never seen whole in the first place. */
const GOES_ON: Say[] = ['start', 'flat', 'missing', 'turning', 'hold', 'settle', 'covered'];

/** A hand is at the object, or it lies flat and may well be larger than the picture. Then nobody has to move back. */
const MAY_BE_CUT: Say[] = ['enough', 'turning', 'hold', 'covered', 'flat', 'reached'];

/** What to put right first, and otherwise what to do next. */
export function guide({ hint, doubt, sight, say, canFinish, isOver, wasFlipped, lack }: Moment): Guidance {
  if (hint === 'dark') return 'dark';
  if (hint === 'slower') return 'slow';
  if (sight === 'gone' || doubt === 'lost' || say === 'gone') return 'lost';
  if (say === 'more') return lack === 'unfilmed' ? 'flip' : 'move';
  if (doubt === 'cut' && !isOver && !MAY_BE_CUT.includes(say)) return 'close';
  // The pictures that count are there, so nothing small gets in the way.
  if (canFinish) return say === 'enough' && !wasFlipped ? 'flip' : GOES_ON.includes(say) ? 'move' : 'done';
  // The border may also be wrong in other ways (`grew`, `shrank`). A hand on the object looks the same, and nobody can do much about it.
  return hint === 'plain' || doubt === 'cut' || doubt === 'aside' ? 'near' : 'move';
}

/** For somebody who goes on with a scan. The object may be gone by now, or the room another one. */
export const showsNothingNew = ({ sight, say }: Pick<Moment, 'sight' | 'say'>): boolean => sight === 'looking' || sight === 'gone' || say === 'more' || say === 'gone';

/**
 * A scan has two rounds, the second one with the object flipped. In between, the person is
 * asked to flip it (`asking`), and does so (`flipping`). Once it is `over`, Done is there, and stays.
 */
export type Round = 'first' | 'asking' | 'flipping' | 'second' | 'over';
/** The object was picked up after there was enough, and not filmed from all around since. */
const FLIPPED: Say[] = ['turning', 'hold', 'settle', 'covered'];

/** Not everything has a second round: a poster, or something that cannot be gone around, is over at once. */
export function nextRound(round: Round, { say, canFinish }: Pick<Moment, 'say' | 'canFinish'>, pictures: number): Round {
  if (round === 'over' || !canFinish) return round;
  if (pictures >= MAX_FRAMES) return 'over';
  if (say === 'gone') return round;
  // It may come once more after the flip, when the page was not sure that a hand did that.
  if (say === 'enough') return round === 'first' ? 'asking' : round === 'second' ? 'over' : round;
  return FLIPPED.includes(say) ? 'second' : 'over';
}

/** The line never looks full, because the button takes its place then. */
const FULLEST = 0.96;
/** In the second round the line stands for more, so what filled all of it fills this much. */
const FIRST_ROUND = 2 / 3;

/** How full the line is in the second round. `sinceTurned` is how much of the way round was filmed since the flip, from 0 to 1. */
export const shareOfBoth = (sinceTurned = 0): number => FIRST_ROUND + (FULLEST - FIRST_ROUND) * sinceTurned;

/** How much of the scan is done, from 0 to 1. It may go down when the object is turned, which nobody should see. */
export const shareFilmed = ({ filled }: Pick<Progress, 'filled'>, pictures: number): number =>
  FULLEST * Math.min(filled.filter(Boolean).length / SECTORS, pictures / MIN_FRAMES);

/** While the person chooses the object. */
export type PickHint = 'loading' | 'looking' | 'found' | 'refused';

export interface Problem {
  title: string;
  more: string;
  /** Another app shows this page, and does not let it have the camera. */
  isInApp?: boolean;
}

export function cameraProblem(error: unknown, userAgent = navigator.userAgent): Problem {
  if (error instanceof OtherShape) return { title: 'This is another camera', more: 'Start a new scan to use it' };
  const name = error instanceof Error || error instanceof DOMException ? error.name : '';
  if ((name === 'NotAllowedError' || name === 'NotSupportedError') && isInApp(userAgent)) {
    return { title: 'Open in your browser', more: 'The camera doesn’t work inside this app', isInApp: true };
  }
  switch (name) {
    case 'NotAllowedError':
      return { title: 'Camera is off', more: 'Allow it in your browser settings' };
    case 'NotFoundError':
    case 'OverconstrainedError':
      return { title: 'No camera found', more: 'Open this page on a phone to scan' };
    case 'NotReadableError':
      return { title: 'Camera is busy', more: 'Close other apps that may use it' };
    case 'NotSupportedError':
      return { title: 'This browser has no camera', more: 'Open the page in Safari or Chrome' };
    default:
      return { title: 'Camera didn’t start', more: 'Reload the page and try again' };
  }
}
