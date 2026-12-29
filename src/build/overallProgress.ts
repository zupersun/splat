import type { Step as OutlineStep } from '../cutout/cutOutObject';
import type { Step as ObjectStep } from './object.worker';

export type BuildStep = OutlineStep | ObjectStep;

/** Where each step starts and ends on the overall bar, by how long it took on an iPhone. */
const STEPS: Record<BuildStep, [number, number]> = {
  loading: [0, 0.02],
  finding: [0.02, 0.03],
  following: [0.03, 0.06],
  reading: [0.06, 0.12],
  placing: [0.12, 0.48],
  shaping: [0.48, 0.55],
  joining: [0.55, 0.62],
  finishing: [0.62, 1],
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
