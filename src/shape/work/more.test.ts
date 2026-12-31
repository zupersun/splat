import { expect, it } from 'vitest';
import type { SolvedPicture } from '../cameras/cameras';
import { newFit, withNew } from './more';
import type { Before } from './pictureWork';

const camerasOf = (pictures: number[]) => pictures.map((picture) => ({ picture }) as SolvedPicture);
const upTo = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => from + i);
/** Of ten pictures, every second one was enough. */
const before = { pictures: 10, used: new Set([0, 2, 4, 6, 8]), solved: { cameras: camerasOf([0, 2, 4, 6, 8]) } } as unknown as Before;

it('looks at every new picture, and of the old ones only at those that were used', () => {
  expect([...withNew(before, 13)]).toEqual([0, 2, 4, 6, 8, 10, 11, 12]);
  expect([...withNew(before, 10)]).toEqual([0, 2, 4, 6, 8]);
});

it('is content when nearly all new pictures have found a place among the old', () => {
  const read = [0, 2, 4, 6, 8, ...upTo(10, 30)];
  const old = [0, 2, 4, 6, 8];
  expect(newFit(before, read, camerasOf([...old, ...upTo(12, 30)]))).toBe(true);
  expect(newFit(before, read, camerasOf([...old, ...upTo(13, 30)]))).toBe(false);
  // The new ones pushed old ones out.
  expect(newFit(before, read, camerasOf([0, 2, 4, 6, ...upTo(10, 30)]))).toBe(false);
  // Nothing new, as when the page died in the next step.
  expect(newFit(before, old, camerasOf(old))).toBe(true);
});
