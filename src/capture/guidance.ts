import { OtherShape } from './camera';
import type { Progress, Say } from './coverage';
import type { Missing } from '../build/missing';
import type { Doubt } from './doubt';
import { MIN_FRAMES } from './limits';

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
const TOO_FAST = 0.6;

export function chooseHint(input: HintInput): Hint {
  if (input.brightness < TOO_DARK) return 'dark';
  if (input.texturedFraction < TOO_PLAIN) return 'plain';
  if (input.speed > TOO_FAST) return 'slower';
  return 'good';
}

const SIDES = { front: 'the side you began with', left: 'its left side', back: 'the back', right: 'its right side' };

/** With these the page says that the scan ends. */
const LAST_WORDS: Partial<Record<Say, string>> = {
  reached: 'If that is all you can reach, hold still to finish',
  'last-side': 'That may be every side. Hold still to finish, or show another',
  enough: 'All the way round. Turn it over to show the underside, or wait to finish',
  again: 'Show another side, or wait to finish',
};
export const saysItEnds = (text: string | undefined): boolean => Object.values(LAST_WORDS).some((words) => words === text);

/** What a build lacked. 'object' when nothing came of it. */
export type Lack = NonNullable<Missing> | 'object';
const MORE_TEXT: Record<Lack, string> = {
  side: 'A side did not fit onto the rest. Turn the object a little at a time, film around it after each turn, and tap Finish when done',
  unfilmed: 'One side was never filmed. Turn the object so that you can see it, go around it, and tap Finish when done',
  back: 'Film the side that you want to see from more directions, and tap Finish when done',
  object: 'Move around it slowly, with your hands off it and some of the room in view, and tap Finish when done',
};
const MORE = 'Show it from wherever you want more of it, and tap Finish when done';

/** What to do now, and what is still missing. `lack` is what the last build lacked. With fewer pictures than `MIN_FRAMES` the scan can neither end by itself nor be finished. */
export function whatNow({ say, missing, isGuess }: Pick<Progress, 'say' | 'missing' | 'isGuess'>, pictures: number, lack?: Lack): string {
  const canEnd = pictures >= MIN_FRAMES;
  const [last, ...others] = missing.map((side) => SIDES[side]).reverse();
  const stillMissing = `Still missing: ${others.length ? `${others.reverse().join(', ')} and ${last}` : last ?? 'a few gaps in between'}`;
  if (say === 'more' && canEnd) return lack ? MORE_TEXT[lack] : last ? stillMissing : MORE;
  switch (say) {
    case 'more':
    case 'start':
      return 'Show it slowly from every side you can reach';
    case 'flat':
      return `Move from side to side, as far as you can${canEnd ? ', then tap Finish early' : ''}`;
    case 'missing':
      if (isGuess) return 'Go on around it, or turn it further';
      return stillMissing;
    case 'turning':
      return 'Let go when it shows another side';
    case 'hold':
      return 'Hold still for a moment';
    case 'settle':
      return 'Now go part of the way around it';
    case 'nothing-new':
      return `Nothing new from here. Show another side${canEnd ? ', or tap Finish' : ''}`;
    case 'covered':
      return 'Let it lie still, and keep all of it in view';
    case 'gone':
      return 'Point the phone at your object';
    default:
      return canEnd ? LAST_WORDS[say]! : 'A few more pictures are needed. Go over it once more, slowly';
  }
}

/** What the person reads while filming: what to put right first, and otherwise what to do next. */
export function guide(hint: Hint, doubt: Doubt | null, progress: Pick<Progress, 'say' | 'missing' | 'isGuess'> | undefined, pictures: number, lack?: Lack): string {
  const now = whatNow(progress ?? { say: 'start', missing: [], isGuess: false }, pictures, lack);
  if (hint === 'dark' || hint === 'slower') return HINT_TEXT[hint];
  // The pictures that count are there. Whoever films more has to know what is wrong with it.
  if (saysItEnds(now) && progress!.say !== 'again') return now;
  // The hand that turns it changes the outline.
  const isHand = (progress?.say === 'turning' || progress?.say === 'hold') && (doubt === 'grew' || doubt === 'shrank');
  return hint !== 'good' ? HINT_TEXT[hint] : doubt && !isHand ? DOUBT_TEXT[doubt] : now;
}

/** While the person chooses the object. */
export type PickHint = 'loading' | 'unavailable' | 'looking' | 'found' | 'refused';
export const PICK_TEXT: Record<PickHint, string> = {
  loading: 'Getting ready to find your object. This is only needed the first time',
  unavailable: 'Your object cannot be lit up right now. You can film it anyway',
  looking: 'Looking at that spot…',
  found: 'Is all of it lit up? Tap a missing part to add it, or a lit part to take it off',
  refused: 'That tap made no difference. Try another spot',
};

/** While filming, when the border is probably not right. */
export const DOUBT_TEXT: Record<Doubt, string> = {
  lost: 'Your object is out of sight. Point the phone at it',
  grew: 'The border took something along. Move other things away from it',
  shrank: 'The border lost a part. Keep all of it in view',
  cut: 'Part of it is outside the picture. Step back a little',
  aside: 'Part of it is outside the picture. Point the phone at its middle',
};

/** What to put right first. */
export const HINT_TEXT: Record<Exclude<Hint, 'good'>, string> = {
  slower: 'Slow down a little',
  dark: 'Too dark. Turn on a light, or uncover the camera',
  plain: 'Not enough detail. Keep some of the room in view',
};

export function cameraErrorMessage(error: unknown): string {
  if (error instanceof OtherShape) return 'This camera takes pictures of another size than the ones you have. Scan again to use it.';
  const name = error instanceof Error || error instanceof DOMException ? error.name : '';
  switch (name) {
    case 'NotAllowedError':
      return 'Camera access is off. Allow the camera for this site in your browser settings, then try again.';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'No camera found. Open this page on a phone to scan.';
    case 'NotReadableError':
      return 'The camera is busy. Close another app that might be using it, then try again.';
    case 'NotSupportedError':
      return 'This browser cannot use the camera here. Open the page in Safari or Chrome over https.';
    default:
      return 'The camera did not start. Reload the page and try again.';
  }
}
