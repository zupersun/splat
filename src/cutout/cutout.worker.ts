// Runs the outline models away from the page, so the page stays responsive and
// ending this worker frees whatever they left behind. It answers one question
// after the other, in the order they were asked, and keeps the model open
// between them. What to outline when is up to the page: see outliner.ts.

import { DownloadProblem } from '../problems';
import type { Engine, EngineOptions, Picked } from './engine';
import { shown } from './findObject';
import { Follower, type Seen } from './followObject';
import { ThinFollower } from './followThin';
import { HAND_PIXELS, lookAround, type Surroundings } from './hands';
import type { Axes } from '../capture/motion';
import { PORTRAIT_PIXELS, portraitOf, type Portrait } from '../capture/portrait';
import { boxAround, contains, thicker, type Point } from './masks';
import { Pictures } from './pictures';
import { SecondLook } from './secondLook';
import { openSegmenter } from './segmenter';
import { stayHome } from './stayHome';
import { openTracker } from './tracker';
import { longSide, notOnTheEdge, paste, pointIn, regionOf, type PictureSize } from './views';

export type Method = 'tracker' | 'tracker without graphics chip' | 'segmenter';
export interface Outline {
  /** One byte per pixel, row by row: 0 outside the object, 255 inside, in between along the edge. Null when the object is not in the picture. */
  mask: Uint8Array | null;
  /** Its size. The picture scaled down, so the proportions are the same. */
  width: number;
  height: number;
  /** The model's own guess at how right the outline is, 0 to 1. */
  confidence: number;
  /** What tells whether a hand holds the object, once all pictures are there. */
  around: Surroundings | null;
  /** What the object looks like, to tell while filming when it is turned or covered. Null when it is not in the picture. */
  portrait?: Portrait | null;
  /** Whether thin parts were seen in this picture or in one that was outlined before it. */
  thin?: boolean;
  /** From this picture on this was followed instead of what was tapped, because more of the object was found. */
  instead?: Picked;
}
export interface Numbered {
  index: number;
  picture: Blob;
  /** Up in the room as the camera saw it, if known. See motion.ts. */
  up?: Axes;
}
export interface Pick {
  object: Picked;
  outline: Outline;
}

/** The last pictures that were outlined earlier with the object in them, and how many came after those without it. */
export interface After {
  shots: (Numbered & { outline: Outline })[];
  lost: number;
  /** What the object looked like in the last pictures, with or without it, and how much of each it filled. */
  earlier: { portrait: Portrait | null; share: number }[];
}

export type Question =
  | { do: 'open'; method: Method; files: string }
  /** What a tap in a picture picks. `object` is what was picked before, if that was in the same picture. */
  | { do: 'pick'; shot: Numbered; tap: Point; object?: Picked; /** Never something else than `object`. */ only: boolean }
  /** Starts following an object from its own picture, or after some that were outlined earlier. */
  | { do: 'begin'; object: Picked; shot: Numbered; after?: After }
  /** Outlines the picture next to the last one. */
  | { do: 'next'; shot: Numbered };
export type Answer = {
  open: null;
  /** Null when there is nothing there, or when the tap makes no difference. */
  pick: Pick | null;
  /** Null after an earlier outline. */
  begin: Outline | null;
  next: Outline;
};
export type Message =
  | { type: 'loading'; share: number }
  /** The work is still going on. */
  | { type: 'alive' }
  | { type: 'answer'; answer: Answer[Question['do']] }
  | { type: 'failed'; message: string; /** The model files did not arrive. */ download: boolean };

/** Longest side of the outlines. */
const OUTLINE_PIXELS = 480;
/** A tap further from the object than this, in its own sizes, means something else. */
const ELSEWHERE = 0.5;
/**
 * Added around things that are thin all over. Their outlines are two or three
 * pixels wide, and cameras are off by about one, so the shape made from many of
 * them came out without the temples of a pair of glasses.
 */
const THICKER = 1;

// Before anything else: the library is only imported after this.
stayHome(self as never);
// The library loads its program with this when it is there.
(self as { import?: unknown }).import = (url: string) => import(/* @vite-ignore */ url);

const send = (message: Message) => self.postMessage(message);
const pictures = new Pictures();
let engine: Engine | undefined;
let follower: Follower | ThinFollower | undefined;
let following: Picked | undefined;
let secondLook: SecondLook | undefined;
let queue = Promise.resolve();

self.onmessage = ({ data }: MessageEvent<Question>) => {
  queue = queue.then(async () => {
    try {
      send({ type: 'answer', answer: await answer(data) });
    } catch (error) {
      console.warn('Outlining failed', error);
      send({ type: 'failed', message: error instanceof Error ? error.message : String(error), download: error instanceof DownloadProblem });
    }
  });
};

async function answer(question: Question): Promise<Answer[Question['do']]> {
  if (question.do === 'open') {
    const options: EngineOptions = {
      files: question.files,
      delegate: question.method === 'tracker without graphics chip' ? 'CPU' : 'GPU',
      onLoading: (share) => send({ type: 'loading', share }),
      onLook: () => send({ type: 'alive' }),
    };
    engine = await (question.method === 'segmenter' ? openSegmenter : openTracker)(pictures, options);
    return null;
  }
  if (!engine) throw new Error('The model is not open');
  const { shot } = question;
  pictures.add(shot);

  if (question.do === 'pick') {
    follower?.interrupt();
    const object = await pick(engine, question);
    const picked = object && { object, outline: await outlineOf(shot, await engine.start(object.picture, object.view, object.prompt), object) };
    pictures.keepOnly(follower?.needs ?? []);
    return picked;
  }
  if (question.do === 'begin') {
    const { object, after } = question;
    follow(engine, object, await pictures.size(shot.index));
    secondLook = object.thin === 'all' ? undefined : new SecondLook(engine, await pictures.size(shot.index));
    if (after) {
      secondLook?.resume(after.earlier);
      if (!after.shots.length) await follower!.begin();
      after.shots.forEach((one) => pictures.add(one));
      follower!.resume(after.shots.map(({ index, outline: { mask, width, confidence, thin } }) => ({ index, mask: mask!, width, confidence, thin })), after.lost);
      return null;
    }
    return outlineOf(shot, await follower!.begin(), object, follower);
  }
  if (!follower || !following) throw new Error('There is nothing to follow');
  const seen = await follower.next(shot.index);
  const outline = await outlineOf(shot, seen, following, follower);
  const object = await secondLook?.after(shot.index, seen, outline.portrait ?? null, (found) => portraitIn(shot, found));
  if (!object) {
    if (secondLook?.asked) follower.interrupt();
    pictures.keepOnly(follower.needs);
    return outline;
  }
  follow(engine, object, await pictures.size(shot.index));
  const whole = await outlineOf(shot, await follower.begin(), object, follower);
  pictures.keepOnly(follower.needs);
  return { ...whole, instead: object };
}

function follow(eyes: Engine, object: Picked, size: PictureSize): void {
  following = object;
  follower = new (object.thin === 'all' ? ThinFollower : Follower)(eyes, size, object);
}

/**
 * After a tap on the object, that spot is no longer part of it. After a tap
 * beside it, the spot is: as a part of the same object, or as another object.
 */
async function pick(model: Engine, { shot: { index }, tap: place, object, only }: Extract<Question, { do: 'pick' }>): Promise<Picked | null> {
  const tap = notOnTheEdge(place);
  if (!object) return model.find(index, tap);
  const { mask: seen, view } = await model.start(index, object.view, object.prompt);
  const mask = shown(seen, object.thin);
  const size = await pictures.size(index);
  const [x, y] = [tap.x * size.width, tap.y * size.height];
  const inView = pointIn({ x, y }, view);
  const inside = inView !== null && contains(mask, inView);
  const box = regionOf(boxAround(mask) ?? object.prompt.box, view);
  const away = Math.max(box.left - x, x - box.right, box.top - y, y - box.bottom);
  if (only || inside || away < ELSEWHERE * longSide(box)) {
    const corrected = await model.correct(object, tap);
    if (corrected || only || inside) return corrected;
  }
  return model.find(index, tap);
}

async function outlineOf(shot: Numbered, seen: Seen | null, { thin }: Picked, by?: Follower | ThinFollower): Promise<Outline> {
  const { index } = shot;
  const size = await pictures.size(index);
  const [width, height] = scaled(size, OUTLINE_PIXELS);
  if (!seen) return { mask: null, width, height, confidence: 0, around: null, portrait: null, thin: by?.thin };
  const mask = shown(seen.mask, thin);
  const [w, h] = scaled(size, HAND_PIXELS);
  const around = lookAround((await pictures.small(index, w, h)).data, paste(mask, seen.view, size, w, h), w, h);
  const whole = paste(mask, seen.view, size, width, height);
  return { mask: thin === 'all' ? thicker(whole, width, THICKER) : whole, width, height, confidence: seen.confidence, around, portrait: await portraitIn(shot, { ...seen, mask }), thin: by?.thin };
}

async function portraitIn({ index, up }: Numbered, { mask, view }: Seen): Promise<Portrait | null> {
  const size = await pictures.size(index);
  const [width, height] = scaled(size, PORTRAIT_PIXELS);
  return portraitOf((await pictures.small(index, width, height)).data, paste(mask, view, size, width, height), width, height, up);
}

function scaled({ width, height }: PictureSize, longest: number): [number, number] {
  const scale = Math.min(1, longest / Math.max(width, height));
  return [Math.round(width * scale), Math.round(height * scale)];
}
