// Does the heavy work away from the page, so that it stays responsive. One job
// per worker: ending it gives back all memory, which iPhones otherwise keep.

import { ScanProblem } from '../problems';
import { ROOM_TO_REHEARSE } from './levels';
import type { WindowGuess } from '../shape/surface/guessed';
import { buildObject, buildSheet, solveObject, solveWith, type BuildSettings, type SolvedObject, type SolveInput, type SolveStep } from '../shape/fromScan';
import type { Sightings } from '../shape/cameras/features';
import { keeperOf } from '../shape/work/kept';
import type { MakeStep, Stay } from '../shape/makeObject';
import { PictureWork, type Given } from '../shape/work/pictureWork';
import { Rehearsal } from '../shape/work/rehearsal';
import { buffersOf, type Reflections } from '../shape/paint/reflections';
import type { RoughShape } from '../shape/paint/rough';
import { pixelsOf, type CutOut } from '../shape/shot';
import { writeSpz } from '../shape/spz';
import { add, positionOf, scale, turn, type Vec3 } from '../shape/vec';

export type Job =
  | { kind: 'solve'; input: SolveInput }
  | { kind: 'build'; pictures: Blob[]; solved: SolvedObject; settings: BuildSettings; cut?: CutOut; guesses?: Guesses };

/** By number of the picture. */
export type Guesses = (WindowGuess | null | undefined)[];

/** About the pictures of the next job, which is to solve them. The first one says which scan they are of, the last one that these may have been all. */
export type Note =
  | { kind: 'scan'; scanId: number }
  | { kind: 'waiting'; index: number; waiting: Omit<Given, 'outline'> }
  | { kind: 'picture'; index: number; given: Given }
  | { kind: 'sightings'; index: number; sightings: Sightings }
  | { kind: 'turned' }
  | { kind: 'over' }
  | ({ kind: 'perhaps all' } & Pick<SolveInput, 'hands' | 'turns' | 'pauses'>);

export interface Built {
  bytes: ArrayBuffer;
  splats: number;
  /** Where the first picture was taken from, in the file's own space. */
  start: Vec3;
  /** See Made. */
  leftOut: number;
  stays: Stay[];
  open: boolean;
  unseen: number;
  filled: number;
  positions: number;
  pictures: number;
  /** It is one flat sheet, seen from the front. */
  flat: boolean;
  /** See Made. */
  reflections?: Reflections;
}
export type Step = SolveStep | MakeStep;
export type Message =
  | { type: 'progress'; step: Step; share: number }
  | { type: 'log'; line: string }
  | { type: 'shape'; shape: RoughShape }
  | { type: 'solved'; solved: SolvedObject | null; cut?: CutOut }
  | { type: 'built'; built: Built }
  | { type: 'failed'; message: string; aboutScan: boolean };

const scope = self as unknown as { onmessage: ((event: MessageEvent<Job | Note>) => void) | null; postMessage(message: Message, transfer?: Transferable[]): void };
const log = (line: string) => scope.postMessage({ type: 'log', line });
const progress = (step: Step, share: number) => scope.postMessage({ type: 'progress', step, share });
const showShape = (shape: RoughShape) => scope.postMessage({ type: 'shape', shape }, [shape.points.buffer as ArrayBuffer]);
/** The page ends this worker to stop it, so there is nothing to listen to. */
const never = new AbortController().signal;

const work = new PictureWork(log);
const rehearsal = new Rehearsal(work, (input, signal) => solveWith(work, input, signal, log, progress, ROOM_TO_REHEARSE));

let isKept = false;
/** What earlier builds of this scan found is used again, and what this one finds is kept. */
function keepIn(scanId: number) {
  if (!isKept) work.keepIn(keeperOf(scanId));
  isKept = true;
}

scope.onmessage = async ({ data: job }) => {
  if (job.kind === 'scan') return keepIn(job.scanId);
  if (job.kind === 'turned') {
    work.isTurned = true;
    return;
  }
  if (job.kind === 'waiting') return work.expect(job.index, job.waiting);
  if (job.kind === 'over') return work.hurry();
  if (job.kind === 'perhaps all') return rehearsal.begin(job.hands, job.turns, job.pauses);
  if (job.kind === 'picture' || job.kind === 'sightings') {
    rehearsal.drop();
    return job.kind === 'picture' ? work.add(job.index, job.given) : work.saw(job.index, job.sightings);
  }
  try {
    if (job.kind === 'solve') {
      if (job.input.scanId !== undefined) keepIn(job.input.scanId);
      const early = await rehearsal.take(job.input);
      if (early) log('the cameras were looked for before the scan ended');
      const solved = early ? early.solved : await solveObject(job.input, never, log, progress, work);
      const cut = solved ? await work.cutFor(solved) : undefined;
      await work.kept();
      scope.postMessage({ type: 'solved', solved, cut }, pixelsOf(cut));
      return;
    }
    const built = await build(job);
    scope.postMessage({ type: 'built', built }, [built.bytes, ...buffersOf(built.reflections)]);
  } catch (error) {
    const aboutScan = error instanceof ScanProblem;
    scope.postMessage({ type: 'failed', message: aboutScan ? error.message : String(error), aboutScan });
  }
};

/** Straight in front of a sheet, and a little above. */
const FACING: Vec3 = [0, 0.15, 1];

async function build({ pictures, solved, settings, cut, guesses }: Extract<Job, { kind: 'build' }>): Promise<Built> {
  if (solved.flat) {
    const { splats } = await buildSheet(pictures, solved, solved.flat, settings, progress);
    return { bytes: await writeSpz(splats), splats: splats.count, start: FACING, leftOut: solved.flat.others, stays: [], open: false, unseen: 0, filled: 1, positions: 1, pictures: solved.flat.views.length, flat: true };
  }
  const device = await openGraphics();
  const lost = device.lost.then(({ reason, message }): never => {
    throw new Error(`The graphics chip stopped: ${reason} ${message}`);
  });
  const made = await Promise.race([buildObject(device, pictures, solved, settings, never, progress, cut, log, showShape, guesses), lost]);
  lost.catch(() => {}); // Destroying it below also counts as losing it.
  device.destroy();
  const bytes = await writeSpz(made.splats, made.gloss);
  const { toFile, cameras } = made;
  return {
    bytes,
    splats: made.splats.count,
    start: add(scale(turn(toFile.turn, positionOf(cameras[0])), toFile.scale), toFile.slide),
    leftOut: made.leftOut,
    stays: made.stays,
    open: made.open,
    unseen: made.unseen,
    filled: made.filled,
    positions: made.positions,
    pictures: cameras.length,
    flat: false,
    reflections: made.reflections,
  };
}

async function openGraphics(): Promise<GPUDevice> {
  const adapter = await navigator.gpu?.requestAdapter();
  if (!adapter) throw new Error('No graphics chip available');
  const device = await adapter.requestDevice({
    requiredLimits: { maxStorageBufferBindingSize: Math.min(adapter.limits.maxStorageBufferBindingSize, 2 ** 28) },
  });
  log(`graphics limits: buffers ${device.limits.maxStorageBufferBindingSize}, workgroups ${adapter.limits.maxComputeWorkgroupStorageSize}`);
  void device.lost.then(({ reason, message }) => log(`graphics device ended: ${reason} ${message}`));
  let errors = 0;
  device.addEventListener('uncapturederror', ({ error }) => {
    if (errors++ < 20) log(`graphics error: ${error.constructor.name} ${error.message}`);
  });
  return device;
}
