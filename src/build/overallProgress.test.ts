import { expect, it } from 'vitest';
import { OverallProgress, type BuildStep } from './overallProgress';
import { TRIAL } from '../shape/fromScan';

it('fills up over the steps', () => {
  const progress = new OverallProgress();
  const seen = [progress.at('loading', 0), progress.at('following', 0.5), progress.at('placing', 0.5), progress.at('finishing', 1)];
  expect(seen).toEqual([...seen].sort((a, b) => a - b));
  expect(seen[0]).toBe(0);
  expect(seen[3]).toBe(1);
});

it('never goes backwards, even when a step repeats', () => {
  const progress = new OverallProgress();
  const before = progress.at('joining', 0.5);
  expect(progress.at('reading', 0.1)).toBe(before);
});

it('shows about how much of the wait is over, by three builds on an iPhone', () => {
  // How much of the time had passed when a step began, or got that far. Every one first tried half of the pictures.
  const builds: [BuildStep, number, number][][] = [
    [['placing', 0, 0.11], ['placing', TRIAL, 0.24], ['finishing', 0, 0.75], ['finishing', 0.7, 0.92]],
    [['placing', 0, 0.07], ['placing', TRIAL, 0.21], ['finishing', 0, 0.59], ['finishing', 0.7, 0.88]],
    [['placing', 0, 0.01], ['placing', TRIAL, 0.12], ['shaping', 0, 0.43], ['joining', 0, 0.5], ['finishing', 0, 0.59], ['finishing', 0.7, 0.87]],
  ];
  for (const build of builds) {
    const progress = new OverallProgress();
    for (const [step, share, passed] of build) expect(Math.abs(progress.at(step, share) - passed), `${step} ${share}`).toBeLessThan(0.15);
  }
});
