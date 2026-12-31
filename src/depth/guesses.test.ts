import { expect, it } from 'vitest';
import { Groups, TOGETHER } from './guesses';

const collect = () => {
  const seen: number[][] = [];
  return { seen, groups: new Groups<string>((group) => seen.push(group.map(({ index }) => index))) };
};

it('puts the same pictures together, in whatever order they come', () => {
  const [a, b] = [collect(), collect()];
  const numbers = Array.from({ length: 2 * TOGETHER }, (_, i) => i);
  for (const i of numbers) a.groups.add(i, '');
  for (const i of [...numbers].reverse()) b.groups.add(i, '');
  expect(a.seen).toEqual([numbers.slice(0, TOGETHER), numbers.slice(TOGETHER)]);
  expect([...b.seen].reverse()).toEqual(a.seen);
});

it('gives what is left once there are no more', () => {
  const { seen, groups } = collect();
  for (const i of [TOGETHER + 1, 2, 0]) groups.add(i, '');
  expect(seen).toEqual([]);
  groups.finish();
  expect(seen).toEqual([[0, 2], [TOGETHER + 1]]);
});
