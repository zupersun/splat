// Turns the saved pictures of one scan into a splat, on this device:
// 1. find the object's outline in every picture;
// 2. work out from the room where each picture was taken, and when the object was turned;
// 3. measure the object's surface, join its sides, and lay painted splats on it.
// Each step can be saved, so a page that the phone kills can carry on.

import { upFrom } from '../capture/motion';
import { cutOutObject, type Outline, type Tap } from '../cutout/cutOutObject';
import type { LiveOutlines } from '../cutout/liveOutlines';
import type { Outliner, Pick } from '../cutout/outliner';
import { startGuessing } from '../depth/trial';
import { isSlow } from '../device/pageSpeed';
import { phoneLog, testingOnPhone } from '../phoneLog';
import { ScanProblem } from '../problems';
import type { Sightings } from '../shape/cameras/features';
import type { SolvedObject } from '../shape/fromScan';
import type { Reflections } from '../shape/paint/reflections';
import type { CutOut } from '../shape/shot';
import { shine } from '../shine';
import type { Vec3 } from '../shape/vec';
import { pausesIn, type CapturedFrame } from '../store/scanStore';
import { LEVELS, ROOM_FOR_MODEL } from './levels';
import { adviceFor, type Advice } from './advice';
import { whatIsMissing, type Missing } from './missing';
import { OverallProgress, type BuildStep } from './overallProgress';
import { runJob } from './runJob';

/** Fewer pictures than this leave big holes in the object. */
const MIN_USED = 8;
export const NOTHING_THERE = 'Nothing stood out where you tapped. Tap the middle of the object.';
/** Below this share of filled outlines, thin parts such as wires are missing. */
const MOSTLY_FILLED = 0.75;

export interface BuiltSplat {
  bytes: ArrayBuffer;
  /** Where the first picture was taken from. The object is upright at 0, 0, 0. */
  view: { start: [number, number, number] };
  /** For shiny things, while that is on trial. */
  reflections?: Reflections;
  stats: BuildStats;
}

export interface BuildStats {
  pictures: number;
  used: number;
  /** Pictures that were not needed, because the others showed enough. */
  spared?: number;
  /** Ways the object lay during the scan. */
  positions: number;
  splats: number;
  seconds: number;
  /** Thin parts are probably missing. */
  gaps: boolean;
  missing: Missing;
  /** What to do differently next time, if that would help. */
  advice: Advice | null;
  light: boolean;
}

export interface BuildOptions {
  tap: Tap;
  /** Its model may be open already. */
  outliner: Outliner;
  /** Outlines that are still being made, since filming. */
  live?: LiveOutlines;
  /** How many earlier tries on this scan died. Each step up asks less of the phone. */
  level: number;
  /** What earlier tries, or the page during filming, worked out. */
  saved: { outlines: (Outline | undefined)[]; sightings: (Sightings | undefined)[]; solved?: SolvedObject; /** How long that took. */ seconds: number };
  /** Where to keep what is found in the pictures, for the next time. */
  scanId: number;
  signal: AbortSignal;
  onProgress(fraction: number, step: BuildStep): void;
  /** The object as a few points, once its shape is roughly known. Not for flat things, nor when the build fails before. */
  onShape?(points: Float32Array, up: Vec3): void;
  /** What the tap picked, when that was not known yet. */
  onPicked(pick: Pick): void;
  onOutline(picture: number, outline: Outline): void;
  onSolved(solved: SolvedObject): Promise<void>;
  /** Loads the page afresh, if the build can carry on from the saved steps. Then it does not return. */
  onNeedsFreshPage(): Promise<void>;
}

export async function buildScan(frames: CapturedFrame[], options: BuildOptions): Promise<BuiltSplat> {
  const { tap, outliner, live, level, saved, scanId, signal, onProgress, onShape, onPicked, onOutline, onSolved, onNeedsFreshPage } = options;
  const { solvePixels, ...settings } = LEVELS[Math.min(level, LEVELS.length - 1)];
  const started = performance.now();
  const pictures = frames.map((frame) => frame.image);
  const overall = new OverallProgress();
  const report = (step: BuildStep, share: number) => onProgress(overall.at(step, share), step);

  let { solved } = saved;
  /** What the build can start with, when the cameras were only just found. */
  let ready: CutOut | undefined;
  // It takes some memory, so not after memory was short.
  const guessing = level === 0 ? (live?.options.solving?.guessing ?? startGuessing()) : undefined;
  signal.addEventListener('abort', () => guessing?.stop());
  if (!solved) {
    outliner.keepOpen = true;
    const cut = await cutOutObject(outliner, pictures, tap, { known: saved.outlines, ups: frames.map(({ turn }) => turn && upFrom(turn)), live, signal, onProgress: report, onPicked, onOutline });
    if (!cut) throw new ScanProblem(NOTHING_THERE, true);
    const seen = cut.outlines.filter((o) => o.mask).length;
    if (seen < MIN_USED) throw new ScanProblem(`That was only found in ${seen} of your ${pictures.length} pictures. Tap the middle of the object, or try another picture.`, true);
    // For a correction, unless memory was short before.
    outliner.keepOpen = level === 0 && pictures.length <= ROOM_FOR_MODEL;
    if (isSlow('after the outlines')) await onNeedsFreshPage();
    signal.throwIfAborted();
    const { outlines, hands } = cut;
    outlines.forEach(({ mask, width, height }, i) => guessing?.add(i, pictures[i], mask && { mask, width, height }));
    guessing?.noMore();
    const { solved: found, cut: ahead } = await runJob(
      {
        kind: 'solve',
        input: {
          pictures,
          sightings: saved.sightings,
          scanId,
          outlines: outlines.map(({ mask, width, height }) => mask && { mask, width, height }),
          hands,
          turns: frames.map(({ turn }) => turn),
          pauses: pausesIn(frames),
          solvePixels,
        },
      },
      signal,
      report,
      live?.options.solving?.take(),
    );
    if (!found) throw new ScanProblem('The pictures did not fit together. Move slowly, with some of the room or a newspaper in view.');
    if (found.positions.flat().length < MIN_USED) {
      throw new ScanProblem('The object was seldom lying still. After you turn it, take your hand away and move around it again.');
    }
    solved = found;
    ready = ahead;
    await onSolved(solved);
  }

  if (isSlow('before the shape')) await onNeedsFreshPage();
  signal.throwIfAborted();
  outliner.keepOpen = false; // With it, the next step reached 1 GB.
  solved.outlines.forEach((outline, i) => guessing?.add(i, pictures[i], outline));
  const waited = performance.now();
  const guesses = solved.flat ? guessing?.stop() : await guessing?.finish();
  if (guesses) phoneLog(`waited ${((performance.now() - waited) / 1000).toFixed(1)} s for guessed depths`);
  const { built } = await runJob({ kind: 'build', pictures, solved, settings: { ...settings, reflections: shine.shown || testingOnPhone ? 'mirrors' : undefined }, cut: ready, guesses: guesses ?? undefined }, signal, report, undefined, onShape && (({ points, up }) => onShape(points, up)));
  const thin = built.filled < MOSTLY_FILLED;
  const missing = whatIsMissing({ ...built, thin, unused: frames.length - (solved.spared ?? 0) - built.pictures });
  phoneLog('the phone went around the object by', built.stays.map(({ around, isUsed }) => `${around.toFixed(0)}${isUsed ? '' : ', not used'}`).join('; '));
  return {
    bytes: built.bytes,
    reflections: built.reflections,
    view: { start: built.start },
    stats: {
      pictures: frames.length,
      used: built.pictures,
      spared: solved.spared ?? 0,
      positions: built.positions,
      splats: built.splats,
      seconds: saved.seconds + (performance.now() - started) / 1000,
      gaps: thin,
      missing,
      advice: adviceFor(built.stays, missing),
      light: level > 0,
    },
  };
}
