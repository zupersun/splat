import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, expect, it } from 'vitest';
import { lastObject, tidyScans, wasInterrupted } from './lastScans';
import { ScanStore } from './scanStore';

const camera = { width: 1080, height: 1920, label: '' };
let store: ScanStore;
beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  store = await ScanStore.open();
});

async function scan(pictures: number, finished = false): Promise<number> {
  const id = await store.createScan(camera);
  for (let i = 0; i < pictures; i++) await store.addFrame(id, i, { image: new Blob(['x']), time: i, focus: 1 });
  if (finished) await store.saveProgress(id, { result: 'an object' });
  return id;
}
const tidy = async () => (await tidyScans(store, 5)).map(({ id }) => id);

it('keeps the finished object next to a new scan, until that is finished too', async () => {
  const old = await scan(6, true);
  const fresh = await scan(2);
  expect(await tidy()).toEqual([fresh, old]);
  for (let i = 2; i < 6; i++) await store.addFrame(fresh, i, { image: new Blob(['x']), time: i, focus: 1 });
  expect(await tidy()).toEqual([fresh, old]);
  await store.saveProgress(fresh, { result: 'another object' });
  expect(await tidy()).toEqual([fresh]);
  expect(await store.countFrames(old)).toBe(0);
});

it('removes what nothing can come of any more', async () => {
  const [short, whole, shorter, empty] = [await scan(3), await scan(6), await scan(1), await scan(0)];
  // The newest can still be gone on with, and the whole one can be built.
  expect(await tidy()).toEqual([shorter, whole]);
  expect(await store.has(short)).toBe(false);
  expect(await store.has(empty)).toBe(false);
  expect(await store.countFrames(short)).toBe(0);
});

it('keeps an object that is being made again', async () => {
  const old = await scan(6);
  await store.saveProgress(old, { before: { result: 'an object' } });
  const [, fresh] = [await scan(6), await scan(7)];
  expect(await tidy()).toEqual([fresh, old]);
});

it('offers the last object only when opening the scan page would show it', async () => {
  expect(await lastObject(store)).toBeUndefined();
  const object = await scan(6, true);
  expect(await lastObject(store)).toBe(object);
  await scan(0);
  expect(await lastObject(store)).toBe(object);
  // The scan page would go on with this one.
  await scan(6);
  expect(await lastObject(store)).toBeUndefined();
});

it('knows a scan that the phone broke off while filming from one that is being built', async () => {
  const id = await scan(6);
  const isBroken = async () => wasInterrupted((await tidyScans(store, 5))[0]);
  expect(await isBroken()).toBe(false);
  await store.saveProgress(id, { version: 1, tap: { picture: 0, x: 0.5, y: 0.5 }, isFilming: true });
  expect(await isBroken()).toBe(true);
  await store.saveProgress(id, { attempts: 1, isFilming: undefined });
  expect(await isBroken()).toBe(false);
});
