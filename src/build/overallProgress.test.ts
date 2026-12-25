import { expect, it } from 'vitest';
import { OverallProgress } from './overallProgress';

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
