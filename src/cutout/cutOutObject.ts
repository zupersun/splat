// Finds the outline of one object in every picture of a scan, on this device.
// Those that were made while filming, or before the page was loaded again, are
// taken over. The rest follow here, in the same way.

import type { Axes } from '../capture/motion';
import { phoneLog } from '../phoneLog';
import { DownloadProblem } from '../problems';
import type { Picked } from './engine';
import type { After, Numbered } from './cutout.worker';
import { REMEMBERS } from './followObject';
import { areaOf } from './masks';
import { handsNear } from './hands';
import type { LiveOutlines } from './liveOutlines';
import { methods, type Outline, type Outliner, type Pick } from './outliner';

const NOTHING = new Uint8Array(1);

export type { Outline } from './outliner';
export type Step = 'loading' | 'finding' | 'following';

export interface Tap {
  /** Which picture was tapped, counting from 0 in filming order. */
  picture: number;
  /** Where, in shares of the picture's width and height. */
  x: number;
  y: number;
  /** When. Tells outlines that came of this tap from those of an earlier one. */
  at?: number;
  /** What was found there, after any corrections. */
  object?: Picked;
}
export interface CutOut {
  /** One per picture, in the same order. */
  outlines: Outline[];
  /** Per picture, whether a hand seems to hold or touch the object. A guess from colours, so not always right. False without an outline. */
  hands: boolean[];
}
export interface CutOutOptions {
  /** Outlines from before, by number of the picture. */
  known?: (Outline | undefined)[];
  /** By number of the picture. See `Numbered`. */
  ups?: (Axes | undefined)[];
  /** The work that began while filming, which may still be going on. */
  live?: LiveOutlines;
  signal?: AbortSignal;
  /** `share` runs from 0 to 1 within each step. */
  onProgress?(step: Step, share: number): void;
  /** What the tap picked, when that was not known yet. */
  onPicked?(pick: Pick): void;
  /** Every new outline as soon as it is there. */
  onOutline?(picture: number, outline: Outline): void;
}

/** Null when there is no object at the tap. The model stays open. Fails with a DownloadProblem when there is no connection to fetch it. */
export async function cutOutObject(outliner: Outliner, pictures: Blob[], tap: Tap, { known = [], ups, live, signal, onProgress, onPicked, onOutline }: CutOutOptions = {}): Promise<CutOut | null> {
  const started = performance.now();
  const outlines: (Outline | undefined)[] = pictures.map((_, i) => live?.outlines[i] ?? known[i]);
  let { object } = tap;
  let made = 0;
  const report = () => onProgress?.('following', outlines.filter((outline) => outline).length / pictures.length);
  const keep = (index: number, outline: Outline) => {
    outlines[index] = outline;
    made++;
    onOutline?.(index, outline);
    report();
  };
  const shot = (index: number): Numbered => ({ index, picture: pictures[index], up: ups?.[index] });

  outliner.onLoading = (share) => { if (!signal?.aborted) onProgress?.('loading', share); };
  if (live) {
    if (live.tap.object) report();
    await orAborted(live.finish(pictures.length, keep), signal);
    object = live.tap.object ?? object;
  }
  /** In both directions, because the tap may be in the middle of the scan. */
  const ways = [1, -1].map((step) => {
    const indices: number[] = [];
    for (let i = tap.picture + step; i >= 0 && i < pictures.length; i += step) indices.push(i);
    return indices;
  });
  const complete = () => object !== undefined && outlines.every((outline) => outline);

  async function outlineRest(): Promise<boolean> {
    if (!object) {
      onProgress?.('finding', 0);
      const pick = await orAborted(outliner.pick(shot(tap.picture), tap), signal);
      if (!pick) return false;
      object = pick.object;
      onPicked?.(pick);
    }
    for (const way of ways) {
      const from = way.findIndex((i) => !outlines[i]);
      if (from < 0 && outlines[tap.picture]) continue;
      const start = takeUp(object, shot(tap.picture), way.slice(0, Math.max(0, from)), shot, outlines);
      const first = await orAborted(outliner.begin(start.object, start.shot, start.after), signal);
      if (first && !outlines[tap.picture]) keep(tap.picture, first);
      if (from < 0) continue;
      for (const index of way.slice(from)) {
        signal?.throwIfAborted();
        keep(index, await orAborted(outliner.next(shot(index)), signal));
      }
    }
    return true;
  }

  let problem: unknown;
  // After a failure the next way goes on where this one stopped.
  for (const method of complete() ? [] : methods()) {
    try {
      const opened = await orAborted(outliner.open(method), signal);
      if (!(await outlineRest())) return null;
      phoneLog('outlines:', opened);
      break;
    } catch (error) {
      signal?.throwIfAborted();
      if (error instanceof DownloadProblem) throw error;
      console.warn(`Outlining with ${method} failed`, error);
      problem = error;
      outliner.close();
    }
  }
  // From here on it is opened for a correction, which is no part of this work.
  outliner.onLoading = () => {};
  if (!complete()) throw problem;
  const all = outlines as Outline[];
  const hands = handsNear(all.map(({ around }) => around));
  phoneLog(`outlines: ${all.filter(({ mask }) => mask).length} of ${pictures.length}, hands in ${hands.filter(Boolean).length}; ${made} made after filming, in ${((performance.now() - started) / 1000).toFixed(1)}`);
  return { outlines: all, hands };
}

/**
 * What the model has to be shown, to go on after the pictures `before` as if it
 * had never stopped. They are in the order in which it saw them. `object` was
 * tapped in `first`, unless more of it was found in one of them.
 */
export function takeUp(object: Picked, first: Numbered, before: number[], shot: (index: number) => Numbered, outlines: (Outline | undefined)[]): { object: Picked; shot: Numbered; after?: After } {
  const found = before.findLastIndex((i) => outlines[i]!.instead);
  const since = before.slice(found + 1);
  const seen = since.filter((i) => outlines[i]!.mask).slice(-REMEMBERS);
  const after = found < 0 && !seen.length ? undefined : {
    shots: seen.map((index) => ({ ...shot(index), outline: outlines[index]! })),
    lost: since.length - 1 - (seen.length ? since.indexOf(seen.at(-1)!) : -1),
    earlier: before.slice(-REMEMBERS).map((i) => ({ portrait: outlines[i]!.portrait ?? null, share: areaOf(outlines[i]!.mask ?? NOTHING) })),
  };
  return found < 0 ? { object, shot: first, after } : { object: outlines[before[found]]!.instead!, shot: shot(before[found]), after };
}

export function orAborted<T>(work: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return work;
  if (signal.aborted) return Promise.reject(signal.reason);
  return new Promise((resolve, reject) => {
    const stop = () => reject(signal.reason);
    signal.addEventListener('abort', stop, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener('abort', stop));
  });
}
