import { expect, it } from 'vitest';
import { BUILD_VERSION } from '../build/version';
import type { BuildProgress } from '../store/scanStore';
import { offersFor } from './offers';

const tap = { picture: 0, x: 0.5, y: 0.5 };
const scan = (id: number, pictures: number, progress: Partial<BuildProgress> = {}) => ({ id, pictures, progress: { attempts: 0, tap, ...progress } });
const said = (...kept: ReturnType<typeof scan>[]) => offersFor(kept).map(({ id, does, label }) => `${id} ${does}: ${label}`);

it('offers a short scan to go on with or delete, next to the last object', () => {
  expect(said(scan(2, 7), scan(1, 40, { result: {}, version: BUILD_VERSION }))).toEqual([
    '2 film: Continue last scan', '2 delete: Delete last scan', '1 open: Open last object', '1 delete: Delete last object',
  ]);
});

it('offers to build what has enough pictures, and to film on while there is room for more', () => {
  expect(said(scan(1, 20))).toEqual(['1 film: Continue last scan', '1 open: Finish last scan', '1 delete: Delete last scan']);
  expect(said(scan(1, 130))).toEqual(['1 open: Finish last scan', '1 delete: Delete last scan']);
  expect(said(scan(1, 40, { tap: undefined }))).toEqual(['1 open: Finish last scan', '1 delete: Delete last scan']);
});

it('tells an object of an older version, and one that is being made again', () => {
  expect(said(scan(1, 40, { result: {}, version: BUILD_VERSION - 1 }))[0]).toBe('1 open: Build last object again');
  expect(said(scan(1, 40, { before: { result: {} } }))[0]).toBe('1 open: Finish last object');
});

it('offers to film more of an object that has more pictures than it was made from', () => {
  const result = { stats: { pictures: 30 } };
  const said1 = (pictures: number, more: Partial<BuildProgress> = {}) => said(scan(1, pictures, { result, version: BUILD_VERSION, ...more }));
  expect(said1(30)).toEqual(['1 open: Open last object', '1 delete: Delete last object']);
  expect(said1(34)).toEqual(['1 open: Finish last object', '1 film: Film more of last object', '1 delete: Delete last object']);
  expect(said1(130)).toEqual(['1 open: Finish last object', '1 delete: Delete last object']);
  // The person went back to the object made from fewer.
  expect(said1(34, { asIs: 34 })).toEqual(['1 open: Open last object', '1 delete: Delete last object']);
  expect(said(scan(1, 34, { before: { result } }))).toEqual(['1 open: Finish last object', '1 film: Film more of last object', '1 delete: Delete last object']);
});

it('tells two unfinished scans apart', () => {
  expect(said(scan(2, 5), scan(1, 40))).toEqual(['2 film: Continue last scan', '2 delete: Delete last scan', '1 open: Finish the scan before that', '1 delete: Delete the scan before that']);
});
