import { OtherShape } from './camera';
import type { Progress } from './coverage';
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
      return 'Go around it slowly, or turn it bit by bit';
    case 'flat':
      return `Move slowly from side to side, as far as you can${canEnd ? '. If that was all, tap Finish early' : ''}`;
    case 'missing':
      if (isGuess) return 'Keep going around it or turning it, until every side was in view';
      return stillMissing;
    case 'nothing-new':
      return `Nothing new to see here. Go further around it, or turn it.${canEnd ? ' If that was all, tap Finish' : ''}`;
    case 'hand':
      return 'It is hard to make out. Take your hand away, and keep all of it in view';
    case 'gone':
      return 'Bring it back into the picture';
  }
  if (!canEnd) return 'A few more pictures are needed. Go over it once more, slowly';
  switch (say) {
    case 'perhaps-done':
      return 'Nothing new to see here. Show another side, or hold still to finish';
    case 'last-side':
      return 'That may be every side. Hold still to finish, or show another side';
    case 'enough':
      return 'You have been all the way round, so the scan stops by itself in a few seconds. To add the underside, lay it on its side now';
    case 'again':
      return 'Keep going. The scan stops by itself when nothing new comes into view';
  }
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
  lost: 'The border has lost your object. Bring it back to the middle, and keep your hands off it',
  grew: 'The border may have taken something along. Move other things and your hands away from it',
  shrank: 'The border may have lost a part. Hold all of it in view, against something of another colour',
  cut: 'Part of it is outside the picture, or your arm came along. Step back a little',
};

/** What to put right first. */
export const HINT_TEXT: Record<Exclude<Hint, 'good'>, string> = {
  slower: 'Slow down a little',
  dark: 'Too dark. Turn on a light',
  plain: 'Not enough detail. Keep some of the room in view',
};

export function cameraErrorMessage(error: unknown): string {
  if (error instanceof OtherShape) return 'Hold the phone the same way up as when you began, then try again.';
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
