import type { BlockMotion, FrameStats } from './frameAnalysis';
import { turnBetween, type Quaternion } from './motion';

// A picture is due after any one of these. When the picture is blurred, waiting
// for a sharp one may take OVERDUE times as long.

/**
 * Movement of the picture, as a share of its width. In Splat.js's tests on a
 * close phone orbit, 20% spacing solved 27 of 96 frames and 10% solved 176 of 181.
 */
const SPACING = 0.1;
/** Turning of the phone, in degrees. */
const TURN = 6;
/** Milliseconds, as long as the phone moves at all, or something does where the object is: it is being turned. */
const WAIT = 600;
const MOVING = 0.03;
const OVERDUE = 1.5;
/**
 * Movement is what the faster third of the picture does. Around an object, near
 * things slide one way, far things the other, and plain or finely grained ones
 * do not seem to move. On a test video of a plain table without a motion
 * sensor, going by the middle of the picture left gaps of up to 40 degrees, at
 * which the solver lost its way. With this and WAIT they stay under 20.
 */
const FASTER = 2 / 3;
/** Pictures from the first half of a stretch are not used, or two neighbours could end up two stretches apart. */
const EARLIEST = 0.5;
/** A frame is blurred when it scores below this share of its recent neighbours. */
const BLUR_RATIO = 0.7;
const RECENT_FRAMES = 30;
const ROUNDING = 1e-6;

export interface PickResult {
  /** This frame is the sharpest of the current stretch: hold on to its picture. */
  isBestSoFar: boolean;
  /** The stretch is over: keep the picture being held. */
  keep: boolean;
}

/** Decides, frame by frame, which pictures of a moving camera are worth keeping. */
export class FramePicker {
  private moved: (BlockMotion | null)[] = [];
  private bestFocus = -1;
  private recentFocus: number[] = [];
  private start: { time: number; turn?: Quaternion } | undefined;

  /** `time` is in milliseconds. `sparing` is how much further apart than usual the pictures should be. `place` is where the object is, in shares of the picture. */
  add(frame: FrameStats, time: number, turn?: Quaternion, sparing = 1, place = { x: 0.5, y: 0.5 }): PickResult {
    const typical = median(this.recentFocus);
    this.recentFocus.push(frame.focus);
    if (this.recentFocus.length > RECENT_FRAMES) this.recentFocus.shift();

    // Adding up direction as well as distance lets hand shake cancel itself out.
    frame.blocks.forEach((block, i) => {
      if (!block) return;
      const total = this.moved[i];
      this.moved[i] = { dx: (total?.dx ?? 0) + block.dx, dy: (total?.dy ?? 0) + block.dy };
    });

    this.start ??= { time, turn };
    // The sensor may take a moment to start.
    this.start.turn ??= turn;
    const distance = quantile(lengths(this.moved), FASTER) + ROUNDING;
    const turned = turn && this.start.turn ? turnBetween(this.start.turn, turn) : 0;
    const near = quantile(lengths(aroundPlace(this.moved, place)), FASTER) + ROUNDING;
    const waited = Math.max(distance, near) >= MOVING ? time - this.start.time : 0;
    const due = Math.max(distance / SPACING, turned / TURN, waited / WAIT) / sparing;

    const isBestSoFar = due >= EARLIEST && frame.focus > this.bestFocus;
    if (isBestSoFar) this.bestFocus = frame.focus;
    const isSharp = this.bestFocus >= typical * BLUR_RATIO;
    const keep = due >= OVERDUE || (due >= 1 && isSharp);
    if (keep) {
      this.moved = [];
      this.bestFocus = -1;
      this.start = { time, turn };
    }
    return { isBestSoFar, keep };
  }
}

/** Median distance over the tracked blocks, so walking forward counts as well as sideways. */
export function typicalDistance(blocks: (BlockMotion | null)[]): number {
  return median(lengths(blocks));
}

/** The four of the 4x4 parts of the picture that meet closest to a place. */
function aroundPlace(moved: (BlockMotion | null)[], { x, y }: { x: number; y: number }): (BlockMotion | null)[] {
  const first = (share: number) => Math.max(0, Math.min(2, Math.round(share * 4) - 1));
  const at = first(y) * 4 + first(x);
  return [at, at + 1, at + 4, at + 5].map((i) => moved[i] ?? null);
}

const lengths = (blocks: (BlockMotion | null)[]) => blocks.filter((b) => b != null).map((b) => Math.hypot(b.dx, b.dy));

const median = (values: number[]) => quantile(values, 0.5);

function quantile(values: number[], share: number): number {
  if (values.length === 0) return 0;
  return [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * share))];
}
