// Where the phone was for every picture, worked out from the room. The room
// keeps still while the person turns the object, so one solve covers the whole
// scan.

import { runSfM, solveTierOpts } from 'splat.js';
import { grayIn, type Features, type PictureFeatures, type Sightings } from './features';
import type { FeatureAnswer, FeatureJob } from './features.worker';
import { believable, FEWEST_LIKELY } from './links';
import { FEWEST, type PairToCheck } from './pairCheck';
import { askOrReplace } from '../work/patience';
import type { Lens, Outline } from '../shot';
import type { Motion, Vec3 } from '../vec';

export interface SolvedPicture extends Motion {
  /** Number of the picture in the scan. */
  picture: number;
}
export interface SolvedScan {
  /** Pictures that could not be placed are missing. */
  cameras: SolvedPicture[];
  /** How many of them the search placed. The others were added by those. */
  searched?: number;
  /** In pixels of a picture this wide and high. */
  focal: number;
  width: number;
  height: number;
  lens: Lens;
  /** Places in the room that the cameras were found from. */
  points: Vec3[];
  /** By number of the picture: where the solver found the features of the room when it looked at them more closely. They go with these cameras only. */
  refined?: Map<number, Pick<Features, 'x' | 'y'>>;
  /** What surely hangs together, if that is not all of it. See links.ts. */
  parts?: number[][];
}

/** The pictures' features where the solver found them. */
export const withRefined = (features: (PictureFeatures | null)[], { refined }: Pick<SolvedScan, 'refined'>): (PictureFeatures | null)[] =>
  features.map((found, i) => found && (refined?.has(i) ? { ...found, room: { ...found.room, ...refined.get(i)! } } : found));

/** More would run a phone out of memory rather than finish sooner. */
const WORKERS = 2;

/** Focal length of a phone filming, as a share of the picture's longer side. See solverFixes.ts. */
export const PHONE_LENS = 0.8;
/** Likewise the share of a picture's points that its place must explain. Right ones explain about 0.9, wrong ones 0.1 to 0.25. */
const LEAST_AGREEING = 0.6;

/** A picture that cannot be read gives null. */
export async function readFeatures(
  pictures: Blob[],
  sightings: (Sightings | undefined)[],
  outlines: (Outline | null)[],
  solvePixels: number,
  signal: AbortSignal,
  log: (line: string) => void,
  onProgress: (share: number) => void,
  /** Told what was found in a picture without sightings. */
  onSightings: (picture: number, found: Sightings) => void = () => {},
  /** What is known already. Null for a picture that cannot be read. */
  known: (PictureFeatures | null | undefined)[] = [],
): Promise<(PictureFeatures | null)[]> {
  const found: (PictureFeatures | null)[] = pictures.map((_, i) => known[i] ?? null);
  const left = pictures.map((_, i) => i).filter((i) => known[i] === undefined);
  let next = 0;
  let unread = left.length;
  onProgress(1 - left.length / pictures.length);
  const workers: Worker[] = [];
  const work = async () => {
    const start = () => {
      const worker = startReader();
      workers.push(worker);
      return worker;
    };
    let worker = start();
    while (next < left.length) {
      const i = left[next++];
      const asked = performance.now();
      const job: FeatureJob = { kind: 'features', picture: pictures[i], outline: outlines[i], solvePixels, ahead: sightings[i] };
      const asking = await askOrReplace(worker, start, (reader) => ask(reader, job, signal));
      worker = asking.worker;
      const { answer } = asking;
      // In seconds. Phones have been far slower at this than computers.
      log(`read picture ${i} in ${((performance.now() - asked) / 1000).toFixed(1)}: ${answer.took}${'problem' in answer ? ` ${answer.problem}` : ''}`);
      if ('features' in answer) {
        found[i] = answer.features;
        if (answer.whole) onSightings(i, answer.whole);
      }
      onProgress(1 - --unread / pictures.length);
    }
  };
  try {
    signal.throwIfAborted();
    await Promise.all(Array.from({ length: Math.min(WORKERS, left.length) }, work));
    return found;
  } finally {
    for (const worker of workers) worker.terminate();
  }
}

/** At once. Safari only notices much later that nobody needs it any more. */
function free({ buffer }: Uint16Array<ArrayBuffer>): void {
  (buffer as ArrayBuffer & { transfer?(length: number): ArrayBuffer }).transfer?.(0);
}

export const startReader = () => new Worker(new URL('./features.worker.ts', import.meta.url), { type: 'module' });

export function ask(worker: Worker, job: FeatureJob, signal?: AbortSignal): Promise<FeatureAnswer> {
  return new Promise((resolve, reject) => {
    const stop = () => reject(signal!.reason);
    signal?.addEventListener('abort', stop, { once: true });
    worker.onmessage = ({ data }: MessageEvent<FeatureAnswer>) => {
      signal?.removeEventListener('abort', stop);
      resolve(data);
    };
    worker.onerror = (event) => {
      signal?.removeEventListener('abort', stop);
      reject(new Error(event.message || 'The feature worker could not start'));
    };
    worker.postMessage(job);
  });
}

/** Per pair of pictures, the numbers of the features that match: one in the first, one in the second, and so on. */
export type MatchPairs = (pairs: [number, number][], onProgress?: (done: number, total: number) => void) => Promise<number[][]>;

/** What is known about the room before the cameras are looked for. */
export interface RoomPairs {
  match: MatchPairs;
  /** Per pair, which of its matches one motion of the camera explains. Null when none does. */
  check(pairs: PairToCheck[]): Promise<(Int32Array | null)[]>;
  /** The same for matches that are not only of the room. */
  checkOthers(pairs: PairToCheck[]): Promise<(Int32Array | null)[]>;
}

/**
 * Null when the pictures do not fit together. `by` says what to look at: the
 * room, the room and the object as if it were a part of it, which it is while
 * nobody turns it, or only the object. The last gives cameras around the object
 * at a scale of their own, and needs the focal length, which so few features
 * cannot tell. `pairs` may have looked at any two pictures already.
 * `placedBefore` is how many pictures an earlier search of the scan placed.
 */
export async function solveCameras(
  features: (PictureFeatures | null)[],
  by: 'room' | 'both' | { focal: number },
  signal: AbortSignal,
  log: (line: string) => void,
  onProgress: (share: number) => void,
  pairs: RoomPairs,
  placedBefore?: number,
  /** In pixels, when an earlier search found it. */
  lens?: number,
): Promise<SolvedScan | null> {
  const onlyObject = typeof by === 'object';
  const used = features.flatMap((f, picture) => (f && !(onlyObject && !f.object.n) ? [{ ...f, picture }] : []));
  if (used.length < 3) return null;
  const { width, height } = used[0];
  const images = await Promise.all(used.map(async ({ width: fw, height: fh, gray, picture }) => ({ fw, fh, gray: await grayIn({ gray }), name: String(picture) })));
  // Splat.js writes into the features that it is given. A second solve would begin with what the first one made of them.
  const given = used.map(({ room, object }) => {
    const all = onlyObject ? object : by === 'both' ? together(room, object) : room;
    return { ...all, x: all.x.slice(), y: all.y.slice() };
  });
  let recon;
  try {
    recon = await runSfM(images, log, () => [0, 0, 0], {
      ...solveTierOpts('quick'),
      pairLens: PHONE_LENS,
      // Tried first. Only when it places too few pictures does Splat.js solve the
      // scan again for each of six lenses, which takes long and much memory.
      focalPrior: PHONE_LENS * Math.max(width, height),
      leastAgreeing: LEAST_AGREEING,
      // One pass instead of several. Splat.js keeps the pass with the smallest
      // error, which on long test scans was often the one with the worst positions.
      initTrials: 1,
      finalTrials: 1,
      workers: WORKERS,
      // Never set uiYield: Splat.js then adjusts the cameras while still adding
      // new ones, for want of an `await`. On computer-made scans that put a third
      // of the cameras up to 7 degrees off. Without it all were within 0.2.
      // Else it solves the scan again, less strictly, when it placed too few
      // pictures. Two of 43 test scans came to that, and it
      // placed no more. See mend.ts for what does help.
      pairRelax: false,
      placedBefore,
      ...(by === 'room' && {
        matchPairs: (_looks: unknown, all: [number, number][], _ratio: number, _log: unknown, _device: unknown, onMatched: (done: number, total: number) => void) =>
          pairs.match(all.map(([a, b]) => [used[a].picture, used[b].picture]), onMatched),
      }),
      checkPairs: (jobs: { i: number; j: number; x1: Float32Array; x2: Float32Array }[]) => {
        const toCheck = jobs.map(({ i, j, x1, x2 }) => ({ a: used[i].picture, b: used[j].picture, x1, x2, focal: PHONE_LENS * Math.max(width, height) }));
        // An object that was turned has sides that only look alike.
        return believable(toCheck, by === 'room' ? pairs.check : pairs.checkOthers, FEWEST, onlyObject);
      },
      fewestMatches: FEWEST_LIKELY,
      ...((onlyObject || lens) && { focalPx: onlyObject ? by.focal : lens, lockIntrinsics: true }),
      signal,
      onEvent: ({ stage, done, total }: { stage: string; done: number; total: number }) => {
        if (stage === 'matching') onProgress(0.3 * (done / total));
        if (stage === 'register') onProgress(0.3 + 0.7 * (done / total));
      },
      _feats: given.map(({ look, ...all }) => ({ ...all, desc: look, sift: true, xn: new Float32Array(all.n), yn: new Float32Array(all.n) })),
    });
  } catch (error) {
    signal.throwIfAborted();
    // Splat.js reports "these pictures do not fit together" as plain errors.
    if (error instanceof Error && /match|sparse|parallax|focal/i.test(error.message)) return null;
    throw error;
  } finally {
    for (const { gray } of images) free(gray);
  }
  return {
    cameras: recon.cams.map(({ imgIdx, R, t }) => ({ picture: used[imgIdx].picture, R: Array.from<number>(R), t: Array.from(t) as Vec3 })).sort((a, b) => a.picture - b.picture),
    searched: recon.cams.length,
    focal: recon.fFeat,
    width,
    height,
    lens: { k1: recon.k1, k2: recon.k2 },
    points: recon.points.map(({ X }) => Array.from(X) as Vec3),
    ...(by === 'room' && { refined: new Map(used.map(({ picture }, i) => [picture, { x: given[i].x, y: given[i].y }])) }),
  };
}

function together(room: Features, object: Features): Features {
  const both = <T extends Float32Array | Uint8Array>(out: T, a: T, b: T): T => {
    out.set(a);
    out.set(b, a.length);
    return out;
  };
  const n = room.n + object.n;
  const numbers = (key: 'x' | 'y' | 'scale' | 'angle') => both(new Float32Array(n), room[key], object[key]);
  return { n, x: numbers('x'), y: numbers('y'), scale: numbers('scale'), angle: numbers('angle'), look: both(new Uint8Array(n * 128), room.look, object.look) };
}
