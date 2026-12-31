import { describe, expect, it } from 'vitest';
import { believable, heldBy, isLikely, isSure, looselyHeld, partsOf } from './links';

/** Two pictures of which so many matches agree. */
const pair = (a: number, b: number, agreeing: number, matches: number) => ({ a, b, agreeing, x1: new Float32Array(matches * 2) });
type Pair = ReturnType<typeof pair>;
const asked: Pair[] = [];
const check = async (pairs: Pair[]) => {
  asked.push(...pairs);
  return pairs.map(({ agreeing }) => (agreeing ? new Int32Array(agreeing) : null));
};
const FEWEST = 25;
const believed = async (pairs: Pair[]) => (await believable(pairs, check, FEWEST)).map((found) => found?.length ?? 0);

it('believes a pair with many matches that agree', () => {
  expect(isSure({ a: 0, b: 1, agreeing: 25, matches: 60 })).toBe(true);
  expect(isSure({ a: 0, b: 1, agreeing: 24, matches: 29 })).toBe(false);
  expect(isSure({ a: 0, b: 1, agreeing: 25, matches: 80 })).toBe(false);
  expect(isLikely({ a: 0, b: 1, agreeing: 24, matches: 29 })).toBe(true);
  expect(isLikely({ a: 0, b: 1, agreeing: 11, matches: 12 })).toBe(false);
});

it('knows what hangs together by way of others', () => {
  const held = heldBy([{ a: 0, b: 1, agreeing: 90, matches: 100 }, { a: 1, b: 2, agreeing: 80, matches: 100 }, { a: 2, b: 3, agreeing: 30, matches: 40 }]);
  expect(held(0, 2)).toBe(true);
  expect(held(0, 3)).toBe(false);
});

it('believes a few matches where a scan would fall in two otherwise', async () => {
  // As in the film of a glass jar, where the phone moved fast between pictures 1 and 2.
  expect(await believed([pair(0, 1, 90, 100), pair(2, 3, 90, 100), pair(1, 2, 22, 41), pair(0, 2, 19, 25), pair(1, 3, 13, 19), pair(0, 3, 0, 16)])).toEqual([90, 90, 22, 19, 13, 0]);
});

it('neither believes them nor looks at them where better pairs hold the scan together', async () => {
  asked.length = 0;
  const few = pair(0, 2, 20, 24);
  expect(await believed([pair(0, 1, 90, 100), pair(1, 2, 90, 100), few, pair(0, 3, 22, 41), pair(2, 3, 90, 100)])).toEqual([90, 90, 0, 0, 90]);
  expect(asked).not.toContain(few);
});

describe('the parts of a scan', () => {
  const [sure, likely] = [{ agreeing: 90, matches: 100 }, { agreeing: 20, matches: 25 }];

  it('are what surely hangs together', () => {
    expect(partsOf([{ a: 0, b: 1, ...sure }, { a: 1, b: 2, ...likely }, { a: 2, b: 3, ...sure }, { a: 3, b: 4, ...sure }])).toEqual([[0, 1], [2, 3, 4]]);
    expect(partsOf([{ a: 0, b: 1, ...sure }, { a: 1, b: 2, ...sure }, { a: 0, b: 2, ...likely }])).toEqual([[0, 1, 2]]);
  });

  it('are also parted by a pair that is just sure, as it may as well have been just below', () => {
    expect(partsOf([{ a: 0, b: 1, ...sure }, { a: 1, b: 2, agreeing: 25, matches: 41 }, { a: 2, b: 3, ...sure }])).toEqual([[0, 1], [2, 3]]);
  });

  it('are one where many weak pairs hold them together', () => {
    const [left, right] = [[0, 1, 2, 3], [4, 5, 6, 7]];
    const within = (part: number[]) => part.slice(1).map((b) => ({ a: part[0], b, ...sure }));
    const between = left.flatMap((a) => right.map((b) => ({ a, b, ...likely })));
    expect(partsOf([...within(left), ...within(right), ...between])).toEqual([[0, 1, 2, 3, 4, 5, 6, 7]]);
    // As in the film of a glass jar, where 46 to 141 matches agreed across the gap.
    expect(partsOf([...within(left), ...within(right), ...between.slice(0, 7)])).toEqual([left, right]);
  });

  it('are held loosely by the largest one in the same position', () => {
    const parts = [[0, 1, 2], [3, 4, 5, 6]];
    expect(looselyHeld(parts, [0, 1, 2, 3, 4, 5, 6])).toEqual([0, 1, 2]);
    // Picture 9 is in none. Of the larger part, few got a place, as in a film of a glass jar.
    expect(looselyHeld(parts, [0, 1, 2, 5, 6, 9])).toEqual([0, 1, 2]);
    expect(looselyHeld(parts, [0, 1, 2])).toEqual([]);
    expect(looselyHeld(undefined, [0, 1, 2])).toEqual([]);
  });

  it('are never a single picture, which gets its place from all the others at once', () => {
    expect(looselyHeld([[0, 1, 2], [3, 4]], [0, 1, 2, 3])).toEqual([]);
    expect(looselyHeld([[0, 1, 2], [3, 4, 5, 6]], [0, 1, 2, 3])).toEqual([]);
  });
});
