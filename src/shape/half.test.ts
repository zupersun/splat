import { expect, it } from 'vitest';
import { isEnough, whichToAdd } from './half';

const shown = Array.from({ length: 40 }, (_, i) => i * 2);
const without = (...lost: number[]) => shown.filter((picture) => !lost.includes(picture));

it('is content with half when the object lay the same way in nearly all of them', () => {
  expect(isEnough(shown, [shown])).toBe(true);
  expect(isEnough(shown, [without(6, 50)])).toBe(true);
});

it('asks for all pictures when the object may have been moved', () => {
  expect(isEnough(shown, [])).toBe(false);
  expect(isEnough(shown, [shown.slice(0, 20), shown.slice(20)])).toBe(false);
  // Two in a row, as when another side was held up for a moment, or one at a time but too many.
  expect(isEnough(shown, [without(76, 78)])).toBe(false);
  expect(isEnough(shown, [without(6, 20, 50)])).toBe(false);
});

it('adds every picture around those that show the object otherwise, after a long stretch in which it lay still', () => {
  const wanted = [...whichToAdd(80, shown, [without(70, 72, 74), [70, 72, 74]])!];
  expect(wanted.filter((picture) => picture < 66)).toEqual(shown.filter((picture) => picture < 66));
  expect(wanted.filter((picture) => picture >= 67 && picture <= 77)).toEqual([67, 68, 69, 70, 71, 72, 73, 74, 75, 76, 77]);
});

it('knows a long stretch by how long it lasted, though a picture in it is of no use', () => {
  const first = shown.slice(0, 24).filter((picture) => picture !== 6);
  const wanted = whichToAdd(80, shown, [first, shown.slice(24)]);
  expect(wanted?.has(5)).toBe(true);
  expect(wanted?.has(21)).toBe(false);
});

it('adds all pictures when no stretch was long, instead of starting again without the half', () => {
  expect(whichToAdd(80, shown, [shown.slice(0, 20), shown.slice(20)])?.size).toBe(80);
});

it('gives up the half when it shows nothing that lay still', () => {
  expect(whichToAdd(80, shown, [])).toBeUndefined();
});

it('adds the rest to the half also when that takes nearly all of them, as the cameras of the half are known by then', () => {
  expect(whichToAdd(80, shown, [shown.filter((_, i) => i % 3 !== 0)])?.size).toBeGreaterThan(75);
});
