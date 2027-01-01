import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Tap } from '../cutout/cutOutObject';
import { FakeOutliner } from '../cutout/fakeOutliner';
import { LiveOutlines } from '../cutout/liveOutlines';
import { FakeDocument } from './fakeDocument';
import type { Job } from './object.worker';
import type { State } from './BuildScreen';

const SOLVED = { positions: [[0, 1, 2, 3, 4, 5, 6, 7, 8]], outlines: [] };
const BUILT = { bytes: new ArrayBuffer(1), start: [0, 0, 1], leftOut: 0, stays: [], open: false, unseen: 0, filled: 1, positions: 1, pictures: 9, splats: 5, flat: false };
let job: (job: Job) => Promise<unknown>;
let slow = false;
let mayReload = true;
vi.mock('../device/pageSpeed', () => ({ isSlow: () => slow }));
const counted: string[] = [];
vi.mock('../tally', () => ({ tally: (what: string) => counted.push(what) }));
vi.mock('./runJob', () => ({ runJob: (asked: Job) => job(asked) }));
vi.mock('../viewer/SplatViewer', () => ({ SplatViewer: () => null }));
vi.mock('../cutout/outliner', async (original) => ({ ...(await original<typeof import('../cutout/outliner')>()), methods: () => ['tracker'] }));
const { build, goBack } = await import('./BuildScreen');
const { ScanStore } = await import('../store/scanStore');
const { outlinesOf } = await import('./version');

const kept = () => {
  const map = new Map<string, string>();
  return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => map.set(k, v), removeItem: (k: string) => map.delete(k) };
};
beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  vi.stubGlobal('document', new FakeDocument());
  vi.stubGlobal('sessionStorage', kept());
  vi.stubGlobal('localStorage', kept());
  vi.stubGlobal('addEventListener', () => {});
  vi.stubGlobal('location', { reload: vi.fn() });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  job = async ({ kind }) => (kind === 'solve' ? { solved: SOLVED } : { built: BUILT });
  slow = false;
  mayReload = true;
  counted.length = 0;
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function scan(pictures = 12) {
  const store = await ScanStore.open();
  const scanId = await store.createScan({ width: 1, height: 1, label: '' });
  for (let i = 0; i < pictures; i++) await store.addFrame(scanId, i, { image: new Blob([String(i)]), time: i, focus: 1 });
  await store.saveProgress(scanId, { tap: { picture: 0, x: 0.5, y: 0.5 } });
  const outliner = new FakeOutliner();
  const run = async (newTap?: Tap, signal = new AbortController().signal, live?: LiveOutlines, states: State[] = []) => {
    outliner.calls = [];
    const work = { store, scanId, outliner: outliner.real, live, readFrames: () => store.frames(scanId), unsaved: { splat: null }, signal, mayReload: () => mayReload, show: (state: State) => states.push(state) };
    await build(work, newTap && { tap: newTap, ...FakeOutliner.pick(newTap.picture) });
    return states;
  };
  return { store, scanId, outliner, run };
}
const other: Tap = { picture: 5, x: 0.1, y: 0.1, at: 7, object: FakeOutliner.pick(5).object };

it('keeps the finished object until a new one is saved, and can go back to it', async () => {
  const { store, scanId, outliner, run } = await scan();
  expect((await run()).at(-1)).toMatchObject({ name: 'done', kept: true });
  const first = (await store.progress(scanId)).result;

  // The new tap is on something that is hardly ever in view.
  outliner.hidden = [0, 1, 2, 3, 6, 7, 8, 9, 10, 11];
  expect((await run(other)).at(-1)).toMatchObject({ name: 'choosing', problem: expect.stringContaining('only found in 2 of your 12'), canGoBack: true });
  const { result, before } = await store.progress(scanId);
  expect(result).toBeUndefined();
  expect(before?.result).toEqual(first);

  // Another failure in between must not lose it.
  expect((await run({ ...other, at: 8 })).at(-1)).toMatchObject({ name: 'choosing', canGoBack: true });
  await goBack(store, scanId);
  expect((await run()).at(-1)).toMatchObject({ name: 'done', kept: true });
  expect((await store.progress(scanId)).tap?.picture).toBe(0);
  expect(outliner.calls).toEqual([]);
});

it('forgets the last object once the new one is saved', async () => {
  const { store, scanId, run } = await scan();
  await run();
  const states = await run(other);
  expect(states.at(0)).toMatchObject({ name: 'working', canGoBack: true, chosen: { outline: { confidence: 5 } } });
  expect(states.at(-1)).toMatchObject({ name: 'done' });
  const { tap, before } = await store.progress(scanId);
  expect(tap?.picture).toBe(5);
  expect(before).toBeUndefined();
});

it('shows the object before it deletes earlier scans, and ends once they are gone', async () => {
  const { store, scanId, run } = await scan();
  const earlier = await store.createScan({ width: 1, height: 1, label: '' });
  const states: State[] = [];
  const remove = store.remove.bind(store);
  let shown: State | undefined;
  vi.spyOn(store, 'remove').mockImplementation((ids) => { shown = states.at(-1); return remove(ids); });
  await run(undefined, undefined, undefined, states);
  expect(shown).toMatchObject({ name: 'done', kept: true });
  expect(await store.has(earlier)).toBe(false);
  expect((await store.progress(scanId)).result).toBeDefined();
});

it('keeps a scan that is started as soon as the object shows', async () => {
  const { store, scanId, run } = await scan();
  const earlier = await store.createScan({ width: 1, height: 1, label: '' });
  let next: Promise<number> | undefined;
  const states: State[] = [];
  states.push = (state) => {
    if (state.name === 'done') next = store.createScan({ width: 1, height: 1, label: '' });
    return 0;
  };
  await run(undefined, undefined, undefined, states);
  const started = await next!;
  expect((await store.scans()).map(({ id }) => id)).toEqual([scanId, started]);
  expect(started).toBeGreaterThan(earlier);
});

it('keeps the outline that a new tap picked, so that the next build knows every picture', async () => {
  const { store, scanId, outliner, run } = await scan();
  await run();
  await run(other);
  expect((await store.outlines(scanId, outlinesOf(other))).filter((o) => o)).toHaveLength(12);
  await store.saveProgress(scanId, { result: undefined, solved: undefined });
  expect((await run()).at(-1)).toMatchObject({ name: 'done' });
  expect(outliner.calls.filter((call) => call !== 'close')).toEqual([]);
});

it('has nothing to go back to before the first object', async () => {
  const { outliner, run } = await scan();
  outliner.picks = [null];
  expect((await run()).at(-1)).toMatchObject({ name: 'choosing', canGoBack: false });
});

it('notes that filming is over before it begins to work', async () => {
  const { store, scanId, run } = await scan();
  await store.saveProgress(scanId, { isFilming: true });
  let during: boolean | undefined;
  job = async ({ kind }) => {
    during ??= (await store.progress(scanId)).isFilming ?? false;
    return kind === 'solve' ? { solved: SOLVED } : { built: BUILT };
  };
  await run();
  expect(during).toBe(false);
});

it('uses the outlines that were saved, but not those of another tap', async () => {
  const { store, scanId, outliner, run } = await scan();
  const tap = { picture: 0, x: 0.5, y: 0.5, at: 3, object: FakeOutliner.pick(0).object };
  await store.saveProgress(scanId, { version: (await import('./version')).BUILD_VERSION, tap });
  for (let i = 0; i < 9; i++) await store.saveOutline(scanId, i, outlinesOf(tap), FakeOutliner.outline(i));
  await store.saveOutline(scanId, 9, outlinesOf({ ...tap, at: 2 }), FakeOutliner.outline(9));
  await run();
  expect(outliner.calls.slice(0, 5)).toEqual(['open tracker', 'go on after 8, lost 0', 'next 9', 'next 10', 'next 11']);
  expect((await store.outlines(scanId, outlinesOf(tap))).filter((o) => o)).toHaveLength(12);
});

it('goes on from the saved outlines after the page died in the next step', async () => {
  const { outliner, run } = await scan();
  const stop = new AbortController();
  job = async () => { stop.abort(new Error('the page is gone')); throw stop.signal.reason; };
  await run(undefined, stop.signal);
  job = async ({ kind }) => (kind === 'solve' ? { solved: SOLVED } : { built: BUILT });
  expect((await run()).at(-1)).toMatchObject({ name: 'done' });
  expect(outliner.calls.filter((call) => call !== 'close')).toEqual([]);
});

it('tells the solver what is known already, and where to keep the rest', async () => {
  const { store, scanId, run } = await scan();
  await store.saveSightings(scanId, 4, { n: 4 } as never);
  const jobs: Job[] = [];
  const answer = job;
  job = (asked) => { jobs.push(asked); return answer(asked); };
  await run();
  const [solve] = jobs;
  if (solve.kind !== 'solve') throw new Error('It should start with the solver');
  expect(solve.input.sightings[4]).toEqual({ n: 4 });
  expect(solve.input.scanId).toBe(scanId);
});

it('shows an object made by an older version of the page, without building it again', async () => {
  const { store, scanId, run } = await scan();
  await run();
  await store.saveProgress(scanId, { version: 1 });
  job = async () => { throw new Error('nothing to do'); };
  expect((await run()).at(-1)).toMatchObject({ name: 'done', kept: true });
});

it('keeps an object made by an older version while more pictures are added, and can open it as it is', async () => {
  const { store, scanId, run } = await scan();
  await run();
  await store.saveProgress(scanId, { version: 1 });
  await store.addFrame(scanId, 12, { image: new Blob(['new']), time: 100, focus: 1 });
  job = async ({ kind }) => (kind === 'solve' ? { solved: null } : { built: BUILT });
  expect((await run()).at(-1)).toMatchObject({ name: 'failed', canGoBack: true });
  await goBack(store, scanId);
  expect((await run()).at(-1)).toMatchObject({ name: 'done', kept: true });
});

it('does not load a slow page again under the hands of the person, or without a connection', async () => {
  const { run } = await scan();
  const reload = vi.mocked(location.reload);
  slow = true;
  mayReload = false;
  expect((await run()).at(-1)).toMatchObject({ name: 'done' });
  expect(reload).not.toHaveBeenCalled();
});

it('does not load the page again while pictures are only in its memory, because they would be lost', async () => {
  const { store, scanId, run } = await scan();
  store.holdFrame(scanId, 12, { image: new Blob(['held']), time: 12, focus: 1 });
  const reload = vi.mocked(location.reload);
  slow = true;
  expect((await run()).at(-1)).toMatchObject({ name: 'done' });
  job = async () => Promise.reject(new Error('the graphics chip is gone'));
  await store.saveProgress(scanId, { result: undefined, solved: undefined });
  expect((await run()).at(-1)).toMatchObject({ name: 'failed', canRetry: true });
  expect(reload).not.toHaveBeenCalled();
});

it('asks the browser to keep the finished object, but not one that found no room', async () => {
  const persist = vi.fn(async () => true);
  vi.stubGlobal('navigator', { storage: { persist } });
  const { store, run } = await scan();
  const save = store.saveProgress.bind(store);
  const full = vi.spyOn(store, 'saveProgress').mockImplementation(async (id, change) => {
    if (change.result) throw new DOMException('', 'QuotaExceededError');
    return save(id, change);
  });
  expect((await run()).at(-1)).toMatchObject({ name: 'done', kept: false });
  expect(persist).not.toHaveBeenCalled();
  full.mockRestore();
  expect((await run()).at(-1)).toMatchObject({ name: 'done', kept: true });
  expect(persist).toHaveBeenCalledOnce();
});

it('lets a correcting tap that is still being looked at finish, though the object is ready', async () => {
  const { outliner, run } = await scan();
  await run();
  expect(outliner.calls).not.toContain('close');
  expect(outliner.keepOpen).toBe(false);
});

it('keeps the last scan until the new object is saved', async () => {
  const last = await scan();
  await last.run();
  const next = await scan();
  // A build that fails changes nothing.
  next.outliner.picks = [null];
  expect((await next.run()).at(-1)).toMatchObject({ name: 'choosing' });
  expect((await next.store.progress(last.scanId)).result).toBeDefined();
  expect((await next.run()).at(-1)).toMatchObject({ name: 'done', kept: true });
  expect((await next.store.scans()).map(({ id }) => id)).toEqual([next.scanId]);
});

it('gives up the last scan sooner when there is no room for both objects', async () => {
  const last = await scan();
  const { store, scanId, run } = await scan();
  const save = store.saveProgress.bind(store);
  vi.spyOn(store, 'saveProgress').mockImplementation(async (id, change) => {
    if (change.result && (await store.has(last.scanId))) throw new DOMException('', 'QuotaExceededError');
    return save(id, change);
  });
  expect((await run()).at(-1)).toMatchObject({ name: 'done', kept: true });
  expect((await store.progress(scanId)).result).toBeDefined();
});

/** Built from fewer pictures than there are now. */
async function filmedMore() {
  const made = await scan();
  await made.run();
  const { store, scanId } = made;
  const film = async (more: number) => {
    const { frames } = await store.reopen(scanId);
    for (let i = 0; i < more; i++) await store.addFrame(scanId, frames.length + i, { image: new Blob(['new']), time: 100 + i, focus: 1, afterPause: i === 0 });
  };
  return { ...made, film };
}

it('shows the object as it is when nothing more was filmed, and closes what was made ready for more', async () => {
  const { scanId, store, outliner, run, film } = await filmedMore();
  const { result } = await store.progress(scanId);
  await film(0);
  outliner.keepOpen = true;
  const live = { stop: vi.fn() } as unknown as LiveOutlines;
  expect(await run(undefined, undefined, live)).toEqual([{ name: 'done', splat: result, kept: true, canGoBack: false }]);
  expect(live.stop).toHaveBeenCalled();
  expect(outliner.keepOpen).toBe(false);
});

it('builds again from all pictures after more were filmed, with what was found before, and tells the solver of the pause', async () => {
  const { store, scanId, outliner, run, film } = await filmedMore();
  await store.saveProgress(scanId, { seconds: 1000 });
  await film(6);
  const jobs: Job[] = [];
  const answer = job;
  job = (asked) => { jobs.push(asked); return answer(asked); };
  const states = await run();
  expect(states[0]).toMatchObject({ name: 'working', canGoBack: true });
  expect(states.at(-1)).toMatchObject({ name: 'done', kept: true, canGoBack: false, splat: { stats: { pictures: 18 } } });
  expect((states.at(-1) as { splat: { stats: { seconds: number } } }).splat.stats.seconds).toBeLessThan(100);
  expect(outliner.calls.slice(0, 3)).toEqual(['open tracker', 'go on after 11, lost 0', 'next 12']);
  expect(jobs[0]).toMatchObject({ kind: 'solve', input: { pauses: [12] } });
  expect((await store.progress(scanId)).before).toBeUndefined();
});

it('goes back to the object from before when the build with more pictures fails, and builds again only after even more', async () => {
  const { store, scanId, run, film } = await filmedMore();
  const { result } = await store.progress(scanId);
  const answer = job;
  await film(6);
  job = async () => ({ solved: null });
  expect((await run()).at(-1)).toMatchObject({ name: 'failed', canGoBack: true });
  await goBack(store, scanId);
  job = answer;
  expect(await run()).toEqual([{ name: 'done', splat: result, kept: true, canGoBack: false }]);
  await film(2);
  expect((await run()).at(-1)).toMatchObject({ name: 'done', splat: { stats: { pictures: 20 } } });
});

it('keeps the object from before next to one that came out worse with more pictures', async () => {
  const { store, scanId, run, film } = await filmedMore();
  const { result } = await store.progress(scanId);
  const worse = [{ ...BUILT, pictures: 8 }, { ...BUILT, open: true, unseen: 0.2 }];
  for (const built of worse) {
    await film(3);
    job = async ({ kind }) => (kind === 'solve' ? { solved: SOLVED } : { built });
    expect((await run()).at(-1)).toMatchObject({ name: 'done', canGoBack: true });
    // Also when the page is opened again.
    expect((await run()).at(-1)).toMatchObject({ name: 'done', canGoBack: true, splat: { stats: { used: built.pictures } } });
    await goBack(store, scanId);
    expect((await run()).at(-1)).toEqual({ name: 'done', splat: result, kept: true, canGoBack: false });
  }
});

it('says that a scan is gone instead of building it', async () => {
  const { store, scanId, run } = await scan();
  await store.remove([scanId]);
  expect(await run()).toEqual([{ name: 'failed', message: expect.stringContaining('deleted in another tab'), canRetry: false, canGoBack: false }]);
});

it.each([[undefined, undefined, true], [7, 7, true], [7, undefined, false], [7, 8, false]])('goes on with what was worked out while filming if it was about this tap (%s and %s)', async (at, liveAt, uses) => {
  const { store, scanId, outliner, run } = await scan();
  await store.saveProgress(scanId, { tap: { picture: 0, x: 0.5, y: 0.5, at } });
  const take = vi.fn();
  const pictures = (await store.frames(scanId)).map(({ image }) => image);
  const live = new LiveOutlines(outliner.real, { picture: 0, x: 0.5, y: 0.5, at: liveAt }, { onPicked() {}, onOutline() {}, solving: { waiting() {}, outline() {}, stop() {}, take } as never }, { pictures, outlines: [] });
  expect((await run(undefined, undefined, live)).at(-1)).toMatchObject({ name: 'done' });
  expect(take).toHaveBeenCalledTimes(uses ? 1 : 0);
});

it('never leaves a finished object behind as a scan that was broken off, even if there was no room at first', async () => {
  const { store, scanId, run } = await scan();
  await store.saveProgress(scanId, { isFilming: true });
  await store.createScan({ width: 1, height: 1, label: '' });
  const save = store.saveProgress.bind(store);
  const removeOthers = store.removeOthers.bind(store);
  let isFull = true;
  vi.spyOn(store, 'saveProgress').mockImplementation(async (id, change) => {
    if (isFull) throw new DOMException('', 'QuotaExceededError');
    return save(id, change);
  });
  vi.spyOn(store, 'removeOthers').mockImplementation(async (id) => {
    isFull = false;
    return removeOthers(id);
  });
  expect((await run()).at(-1)).toMatchObject({ name: 'done', kept: true });
  expect((await store.progress(scanId)).isFilming).toBeUndefined();
});

it('counts a scan and its object once, however often it is opened, built again or corrected', async () => {
  const { store, scanId, run } = await scan();
  await store.saveProgress(scanId, { isFilming: true });
  job = async () => { throw new Error('out of memory'); };
  await run();
  expect(counted).toEqual(['scans']);
  job = async ({ kind }) => (kind === 'solve' ? { solved: SOLVED } : { built: BUILT });
  await run();
  expect(counted).toEqual(['scans', 'objects']);
  await run();
  expect((await run(other)).at(-1)).toMatchObject({ name: 'done' });
  await store.saveProgress(scanId, { version: 1 });
  await run();
  expect(counted).toEqual(['scans', 'objects']);
});
