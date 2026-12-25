import type { Step as OutlineStep } from '../cutout/cutOutObject';
import type { Step as ObjectStep } from './object.worker';

export type BuildStep = OutlineStep | ObjectStep;

/** Where each step starts and ends on the overall bar, by how long it took on a Mac. */
const STEPS: Record<BuildStep, [number, number]> = {
  loading: [0, 0.06],
  finding: [0.06, 0.08],
  following: [0.08, 0.16],
  reading: [0.16, 0.32],
  placing: [0.32, 0.55],
  shaping: [0.55, 0.62],
  joining: [0.62, 0.92],
  finishing: [0.92, 1],
};

/** Turns the steps into one bar that never goes backwards. */
export class OverallProgress {
  private highest = 0;

  at(step: BuildStep, share: number): number {
    const [from, to] = STEPS[step];
    this.highest = Math.max(this.highest, from + (to - from) * Math.min(1, share));
    return this.highest;
  }
}
