import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Outline } from '../cutout/cutOutObject';
import type { Sightings } from '../shape/cameras/features';
import type { KeptPairs, KeptPicture } from '../shape/work/kept';
import { ScanGone, ScanStore } from './scanStore';

const camera = { width: 1080, height: 1920, label: 'Back Camera' };
const picture = (...bytes: number[]) => new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' });

/** No room for these, until what earlier builds left is cleared. */
function fill(store: ScanStore, names: string[]) {
  type Inside = { transaction(stores: string[], mode?: IDBTransactionMode): Promise<IDBTransaction> };
  const inside = store as unknown as Inside;
  const open = inside.transaction.bind(store);
  let isFull = true;
  vi.spyOn(inside, 'transaction').mockImplementation(async (stores, mode) => {
    if (mode === 'readwrite' && stores.includes('readings') && stores.includes('pairs')) isFull = false;
    if (isFull && mode === 'readwrite' && stores.some((name) => names.includes(name))) throw new DOMException('full', 'QuotaExceededError');
    return open(stores, mode);
  });
  return { fill: () => { isFull = true; } };
}

describe('ScanStore', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
  });

  it('gives back every frame in capture order after the page reloads', async () => {
    const before = await ScanStore.open();
    const id = await before.createScan(camera);
    // Eleven frames, so ordering by text ("10" before "2") would be caught.
    for (let i = 0; i <= 10; i++) await before.addFrame(id, i, { image: picture(i), time: i * 100, focus: i });

    const after = await ScanStore.open();
    const frames = await after.frames(id);
    expect(frames.map((f) => f.time)).toEqual([0, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000]);
    expect([...new Uint8Array(await frames[10].image.arrayBuffer())]).toEqual([10]);
    expect(frames[10].image.type).toBe('image/jpeg');
  });

  it('lists the scans, the oldest first', async () => {
    const store = await ScanStore.open();
    expect(await store.scans()).toEqual([]);
    const first = await store.createScan(camera, 1000);
    const second = await store.createScan(camera, 2000);
    expect(await store.scans()).toEqual([{ id: first, createdAt: 1000, camera }, { id: second, createdAt: 2000, camera }]);
    expect(await store.has(first)).toBe(true);
    expect(await store.has(99)).toBe(false);
  });

  it('opens the database again when the browser closed it', async () => {
    const store = await ScanStore.open();
    const id = await store.createScan(camera);
    (store as unknown as { db: IDBDatabase }).db.close();
    await store.saveProgress(id, { attempts: 1 });
    expect((await store.progress(id)).attempts).toBe(1);
  });

  it('keeps both of two changes made at once', async () => {
    const store = await ScanStore.open();
    const id = await store.createScan(camera);
    await Promise.all([store.saveProgress(id, { attempts: 1 }), store.saveProgress(id, { version: 7 })]);
    expect(await store.progress(id)).toEqual({ attempts: 1, version: 7 });
  });

  it('saves nothing for a scan that another tab has deleted, and says so', async () => {
    const store = await ScanStore.open();
    const id = await store.createScan(camera);
    await store.remove([id]);
    await expect(store.saveProgress(id, { attempts: 1 })).rejects.toThrow(ScanGone);
    await expect(store.addFrame(id, 0, { image: picture(1), time: 0, focus: 1 })).rejects.toThrow(ScanGone);
    await expect(store.saveSightings(id, 0, {} as Sightings)).rejects.toThrow(ScanGone);
    await expect(store.saveOutline(id, 0, 'tap', {} as Outline)).rejects.toThrow(ScanGone);
    expect((await store.progress(id)).attempts).toBe(0);
    expect(await store.countFrames(id)).toBe(0);
  });

  it('gives back what was found while filming, by number of the picture', async () => {
    const store = await ScanStore.open();
    const id = await store.createScan(camera);
    const found = (n: number) => ({ n, width: 540, height: 960 }) as Sightings;
    await store.saveSightings(id, 11, found(11));
    await store.saveSightings(id, 2, found(2));
    const sightings = await store.sightings(id);
    expect([sightings[2]?.n, sightings[3], sightings[11]?.n]).toEqual([2, undefined, 11]);
    expect(await store.sightings(await store.createScan(camera))).toEqual([]);
  });

  it('gives back the outlines of one tap only', async () => {
    const store = await ScanStore.open();
    const id = await store.createScan(camera);
    const outline = (confidence: number): Outline => ({ mask: new Uint8Array([0, 255]), width: 1, height: 2, confidence, around: null });
    await store.saveOutline(id, 0, 'first tap', outline(0.1));
    await store.saveOutline(id, 1, 'first tap', outline(0.2));
    await store.saveOutline(id, 1, 'second tap', outline(0.9));
    expect(await store.outlines(id, 'first tap')).toEqual([outline(0.1), undefined]);
    expect((await store.outlines(id, 'second tap'))[1]).toEqual(outline(0.9));
    expect(await store.outlines(await store.createScan(camera), 'second tap')).toEqual([]);
  });

  it('leaves out what comes after a picture that could not be saved, because everything goes by their numbers', async () => {
    const store = await ScanStore.open();
    const id = await store.createScan(camera);
    for (const i of [0, 1, 3]) await store.addFrame(id, i, { image: picture(i), time: i, focus: 1 });
    expect((await store.frames(id)).map(({ time }) => time)).toEqual([0, 1]);
    expect(await store.countFrames(id)).toBe(2);
  });

  it('keeps a scan with its landmarks from before outlines were saved', async () => {
    const old = indexedDB.open('splat-scanner', 3);
    old.onupgradeneeded = () => {
      old.result.createObjectStore('scans', { keyPath: 'id', autoIncrement: true }).add({ createdAt: 1, camera });
      old.result.createObjectStore('frames');
      old.result.createObjectStore('progress').put({ attempts: 0, version: 13 }, 1);
      old.result.createObjectStore('sightings').put({ n: 5 }, [1, 0]);
    };
    await new Promise((resolve) => (old.onsuccess = resolve));
    old.result.close();
    const store = await ScanStore.open();
    expect((await store.progress(1)).version).toBe(13);
    expect((await store.sightings(1))[0]?.n).toBe(5);
    expect(await store.outlines(1, 'any')).toEqual([]);
  });

  it('keeps a scan from before the page could look ahead', async () => {
    const old = indexedDB.open('splat-scanner', 2);
    old.onupgradeneeded = () => {
      old.result.createObjectStore('scans', { keyPath: 'id', autoIncrement: true }).add({ createdAt: 1, camera });
      old.result.createObjectStore('frames');
      old.result.createObjectStore('progress').put({ attempts: 0, version: 5 }, 1);
    };
    await new Promise((resolve) => (old.onsuccess = resolve));
    old.result.close();
    const store = await ScanStore.open();
    expect((await store.progress((await store.scans())[0].id)).version).toBe(5);
    expect(await store.sightings(1)).toEqual([]);
    expect(await store.pairs(1)).toBeUndefined();
  });

  it('keeps a scan from when marks were stored, and makes room by letting go of those', async () => {
    const old = indexedDB.open('splat-scanner', 6);
    old.onupgradeneeded = () => {
      old.result.createObjectStore('scans', { keyPath: 'id', autoIncrement: true }).add({ createdAt: 1, camera });
      for (const name of ['frames', 'progress', 'sightings', 'outlines', 'readings', 'pairs', 'guides', 'marks']) old.result.createObjectStore(name);
    };
    await new Promise((resolve) => (old.onsuccess = resolve));
    old.result.close();
    const store = await ScanStore.open();
    expect(await store.has(1)).toBe(true);
    const now = indexedDB.open('splat-scanner');
    await new Promise((resolve) => (now.onsuccess = resolve));
    expect([...now.result.objectStoreNames]).not.toContain('marks');
    now.result.close();
  });

  it('deletes one scan and leaves the others whole', async () => {
    const store = await ScanStore.open();
    const [gone, stays] = [await store.createScan(camera), await store.createScan(camera)];
    for (const id of [gone, stays]) {
      await store.addFrame(id, 0, { image: picture(1), time: 0, focus: 1 });
      await store.saveSightings(id, 0, { n: 5 } as Sightings);
      await store.saveProgress(id, { attempts: 1 });
    }
    await store.remove([gone]);
    const left = async (id: number) => [await store.has(id), await store.countFrames(id), (await store.sightings(id)).length, (await store.progress(id)).attempts];
    expect(await left(gone)).toEqual([false, 0, 0, 0]);
    expect(await left(stays)).toEqual([true, 1, 1, 1]);
    expect(await store.removeOthers(stays)).toBe(false);
    await store.createScan(camera);
    expect(await store.removeOthers(stays)).toBe(true);
    expect((await store.scans()).map(({ id }) => id)).toEqual([stays]);
  });

  it('gives up what earlier builds left when there is no room for anything else', async () => {
    const store = await ScanStore.open();
    const [last, id] = [await store.createScan(camera), await store.createScan(camera)];
    for (const scan of [last, id]) {
      await store.saveReading(scan, 0, { version: 1 } as never);
      await store.savePairs(scan, { version: 1 } as never);
    }
    const room = fill(store, ['frames', 'progress']);
    await store.addFrame(id, 0, { image: picture(1), time: 0, focus: 1 });
    room.fill();
    await store.saveProgress(id, { attempts: 1 });
    expect([await store.countFrames(id), (await store.progress(id)).attempts]).toEqual([1, 1]);
    expect([await store.reading(last, 0), await store.pairs(last), await store.reading(id, 0)]).toEqual([undefined, undefined, undefined]);
    expect(await store.has(last)).toBe(true);
  });

  it('does not give up anything for more of the same', async () => {
    const store = await ScanStore.open();
    const id = await store.createScan(camera);
    await store.saveReading(id, 0, { version: 1 } as never);
    fill(store, ['readings']);
    await expect(store.saveReading(id, 1, { version: 1 } as never)).rejects.toThrow('full');
    expect(await store.reading(id, 0)).toBeDefined();
  });

  it('forgets what the guide knew when pictures are left out', async () => {
    const store = await ScanStore.open();
    const id = await store.createScan(camera);
    for (const i of [0, 1, 3]) await store.addFrame(id, i, { image: picture(1), time: i, focus: 1 });
    await store.saveGuide(id, 'tap', {} as never);
    await store.reopen(id);
    expect(await store.guide(id, 'tap')).toBeUndefined();
    await store.saveGuide(id, 'tap', {} as never);
    await store.reopen(id);
    expect(await store.guide(id, 'tap')).toBeDefined();
  });

  it('opens a scan to go on with it, without what comes after a picture that is missing', async () => {
    const store = await ScanStore.open();
    const id = await store.createScan(camera);
    const tap = { picture: 0, x: 0.5, y: 0.5 };
    await store.saveProgress(id, { tap, solved: 'of fewer pictures' });
    for (const i of [0, 1, 3]) {
      await store.addFrame(id, i, { image: picture(i), time: i, focus: 1 });
      await store.saveSightings(id, i, { n: i } as Sightings);
    }
    const { frames, tap: found } = await store.reopen(id);
    expect([frames.length, found]).toEqual([2, tap]);
    // A new picture 2 comes, and nothing may be left of the old picture 3.
    await store.addFrame(id, 2, { image: picture(2), time: 2, focus: 1 });
    expect(await store.countFrames(id)).toBe(3);
    expect((await store.sightings(id)).length).toBe(2);
    expect((await store.progress(id)).solved).toBeUndefined();
  });

  it('keeps what a build and the guide found out for when more is filmed, but not beyond a picture that is missing', async () => {
    const store = await ScanStore.open();
    const id = await store.createScan(camera);
    for (const i of [0, 1, 3]) {
      await store.addFrame(id, i, { image: picture(i), time: i, focus: 1 });
      await store.saveReading(id, i, { id: i } as KeptPicture);
    }
    await store.savePairs(id, { ids: [0, 1], matches: new Map([[1, new Int32Array([5, 6])]]) } as unknown as KeptPairs);
    await store.saveGuide(id, 'tap 1', { looks: [], findings: {} });
    await store.reopen(id);
    expect((await store.reading(id, 1))?.id).toBe(1);
    expect(await store.reading(id, 3)).toBeUndefined();
    expect((await store.pairs(id))?.matches.get(1)).toEqual(new Int32Array([5, 6]));
    // It goes by numbers that new pictures get now.
    expect(await store.guide(id, 'tap 1')).toBeUndefined();
    await store.saveGuide(id, 'tap 1', { looks: [], findings: {} });
    expect(await store.guide(id, 'tap 1')).toEqual({ looks: [], findings: {} });
    expect(await store.guide(id, 'tap 2')).toBeUndefined();
    await store.remove([id]);
    expect([await store.reading(id, 1), await store.pairs(id), await store.guide(id, 'tap 1')]).toEqual([undefined, undefined, undefined]);
  });

  it('counts the frames of one scan', async () => {
    const store = await ScanStore.open();
    const id = await store.createScan(camera);
    expect(await store.countFrames(id)).toBe(0);
    for (let i = 0; i < 3; i++) await store.addFrame(id, i, { image: picture(i), time: i, focus: 1 });
    expect(await store.countFrames(id)).toBe(3);
  });

  it('leaves earlier scans alone when a new one starts', async () => {
    const store = await ScanStore.open();
    const first = await store.createScan(camera);
    await store.addFrame(first, 0, { image: picture(1), time: 0, focus: 1 });
    await store.createScan(camera);
    expect(await store.frames(first)).toHaveLength(1);
  });

  it('remembers a finished object and the solved cameras', async () => {
    const store = await ScanStore.open();
    const id = await store.createScan(camera);
    expect(await store.progress(id)).toEqual({ attempts: 0 });
    await store.saveProgress(id, { solved: { points: [1, 2] } });
    await store.saveProgress(id, { attempts: 1 });
    expect(await store.progress(id)).toEqual({ attempts: 1, solved: { points: [1, 2] } });
  });

  it('upgrades a phone that still has the first version of the storage', async () => {
    await new Promise<void>((resolve) => {
      const request = indexedDB.open('splat-scanner', 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore('scans', { keyPath: 'id', autoIncrement: true });
        request.result.createObjectStore('frames');
      };
      request.onsuccess = () => {
        request.result.close();
        resolve();
      };
    });
    const store = await ScanStore.open();
    const id = await store.createScan(camera);
    expect(await store.progress(id)).toEqual({ attempts: 0 });
  });

  it('fails instead of waiting when another tab holds the first version open', async () => {
    const old = await new Promise<IDBDatabase>((resolve) => {
      const request = indexedDB.open('splat-scanner', 1);
      request.onsuccess = () => resolve(request.result);
    });
    await expect(ScanStore.open()).rejects.toThrow('another tab');
    old.close();
  });

  it('gives way when a newer version of the page needs to upgrade', async () => {
    await ScanStore.open();
    const upgraded = await new Promise((resolve) => {
      const request = indexedDB.open('splat-scanner', 99);
      request.onsuccess = () => resolve('upgraded');
      request.onblocked = () => resolve('blocked');
    });
    expect(upgraded).toBe('upgraded');
  });

  it('has pictures that found no room in storage as long as the page is open, in their place', async () => {
    const store = await ScanStore.open();
    const [id, other] = [await store.createScan(camera), await store.createScan(camera)];
    const frame = (n: number) => ({ image: picture(n), time: n * 100, focus: n });
    for (const n of [0, 1, 3]) await store.addFrame(id, n, frame(n));
    store.holdFrame(id, 2, frame(2));
    store.holdFrame(id, 4, frame(4));
    expect((await store.frames(id)).map(({ focus }) => focus)).toEqual([0, 1, 2, 3, 4]);
    expect(await store.countFrames(id)).toBe(5);
    expect(await store.countFrames(other)).toBe(0);
    expect((await store.reopen(id)).frames).toHaveLength(5);
    await store.remove([id]);
    expect(await store.countFrames(id)).toBe(0);
  });
});
