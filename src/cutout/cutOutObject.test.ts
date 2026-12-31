import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cutOutObject, takeUp, type Tap } from './cutOutObject';
import { FakeOutliner } from './fakeOutliner';
import { LiveOutlines } from './liveOutlines';
import type { Outline } from './outliner';
import { DownloadProblem } from '../problems';

vi.mock('./outliner', async (original) => ({ ...(await original<typeof import('./outliner')>()), methods: () => ['tracker', 'tracker without graphics chip'] }));
beforeEach(() => void vi.spyOn(console, 'warn').mockImplementation(() => {}));
afterEach(() => vi.restoreAllMocks());

const pictures = (count: number) => Array.from({ length: count }, (_, i) => new Blob([String(i)]));
const tap = (picture = 0): Tap => ({ picture, x: 0.5, y: 0.5 });
const numbers = (outlines: Outline[]) => outlines.map(({ mask, confidence }) => (mask ? confidence : null));

it('goes from the tapped picture to the end, then back to the beginning', async () => {
  const outliner = new FakeOutliner();
  const cut = await cutOutObject(outliner.real, pictures(4), tap(2));
  expect(outliner.calls).toEqual(['open tracker', 'pick 2', 'begin 2', 'next 3', 'begin 2', 'next 1', 'next 0']);
  expect(numbers(cut!.outlines)).toEqual([0, 1, 2, 3]);
});

it('only makes the outlines that are missing', async () => {
  const outliner = new FakeOutliner();
  const known = [0, 1, 2, 3].map((i) => FakeOutliner.outline(i, i !== 3));
  const made: number[] = [];
  const object = FakeOutliner.pick(0).object;
  const cut = await cutOutObject(outliner.real, pictures(6), { ...tap(), object }, { known, onOutline: (i) => { made.push(i); } });
  expect(outliner.calls).toEqual(['open tracker', 'go on after 2, lost 1', 'next 4', 'next 5']);
  expect(made).toEqual([4, 5]);
  expect(numbers(cut!.outlines)).toEqual([0, 1, 2, null, 4, 5]);
});

it('does not even open the model when nothing is missing', async () => {
  const outliner = new FakeOutliner();
  await cutOutObject(outliner.real, pictures(2), { ...tap(), object: FakeOutliner.pick(0).object }, { known: [0, 1].map((i) => FakeOutliner.outline(i)) });
  expect(outliner.calls).toEqual([]);
});

it('goes on in another way after a failure, from where it had got to', async () => {
  const outliner = new FakeOutliner();
  outliner.check = (call) => {
    if (call === 'next 3' && !outliner.calls.includes('close')) throw new Error('The graphics chip stopped');
  };
  const cut = await cutOutObject(outliner.real, pictures(5), tap());
  expect(outliner.calls).toEqual(['open tracker', 'pick 0', 'begin 0', 'next 1', 'next 2', 'next 3', 'close', 'open tracker without graphics chip', 'go on after 2, lost 0', 'next 3', 'next 4']);
  expect(numbers(cut!.outlines)).toEqual([0, 1, 2, 3, 4]);
});

it('says so when there is nothing at the tap, and when the model does not arrive', async () => {
  const outliner = new FakeOutliner();
  outliner.picks = [null];
  expect(await cutOutObject(outliner.real, pictures(3), tap())).toBeNull();
  outliner.check = () => { throw new DownloadProblem('offline'); };
  await expect(cutOutObject(outliner.real, pictures(3), tap())).rejects.toThrow('offline');
});

it('takes over what is being made since filming, and does the rest', async () => {
  const outliner = new FakeOutliner();
  const saved: number[] = [];
  const live = new LiveOutlines(outliner.real, { ...tap(), object: FakeOutliner.pick(0).object }, { onPicked: () => {}, onOutline: (i) => { saved.push(i); } });
  const all = pictures(5);
  // They need not come in order.
  for (const i of [0, 2, 1]) live.add(i, all[i]);
  await vi.waitFor(() => expect(saved).toEqual([0, 1, 2]));
  // The model dies while the last ones are waiting.
  outliner.check = (call) => { if (call === 'next 4' && !outliner.calls.includes('close')) throw new Error('gone'); };
  for (const i of [3, 4]) live.add(i, all[i]);
  const cut = await cutOutObject(outliner.real, all, live.tap, { live });
  expect(numbers(cut!.outlines)).toEqual([0, 1, 2, 3, 4]);
  expect(outliner.calls.slice(-4)).toEqual(['close', 'open tracker', 'go on after 3, lost 0', 'next 4']);
});

it('can start filming before the object is known', async () => {
  const outliner = new FakeOutliner();
  const picked = vi.fn();
  const live = new LiveOutlines(outliner.real, tap(), { onPicked: picked, onOutline: () => {} });
  const all = pictures(2);
  all.forEach((picture, i) => live.add(i, picture));
  await live.finish(2);
  expect(picked).toHaveBeenCalledOnce();
  expect(live.tap.object).toBeDefined();
  expect(numbers(live.outlines)).toEqual([0, 1]);
});

it('tries again while filming when the model did not arrive, but does not keep the build waiting for it', async () => {
  vi.useFakeTimers();
  const outliner = new FakeOutliner();
  let offline = true;
  outliner.check = (call) => { if (offline && call.startsWith('open')) throw new DownloadProblem('offline'); };
  const start = () => {
    const live = new LiveOutlines(outliner.real, tap(), { onPicked: () => {}, onOutline: () => {} });
    live.add(0, new Blob(['0']));
    return live;
  };
  const stuck = start();
  await vi.advanceTimersByTimeAsync(100);
  await stuck.finish(1);
  expect(stuck.outlines).toEqual([]);

  const live = start();
  await vi.advanceTimersByTimeAsync(100);
  offline = false;
  await vi.advanceTimersByTimeAsync(5000);
  expect(numbers(live.outlines)).toEqual([0]);
  vi.useRealTimers();
});

it('stops at once when the build is cancelled', async () => {
  const outliner = new FakeOutliner();
  const stop = new AbortController();
  const work = cutOutObject(outliner.real, pictures(9), tap(), { signal: stop.signal, onOutline: (i) => { if (i === 2) stop.abort(new Error('enough')); } });
  await expect(work).rejects.toThrow('enough');
  expect(outliner.calls.at(-1)).toBe('next 2');
});

it('says nothing about loading once it is done, when the model opens again for a correction', async () => {
  const outliner = new FakeOutliner();
  const steps: string[] = [];
  await cutOutObject(outliner.real, pictures(2), tap(), { onProgress: (step) => { steps.push(step); } });
  outliner.onLoading(0.5);
  expect(steps).not.toContain('loading');
});

it('goes on after a pause as if there had been none', async () => {
  const outliner = new FakeOutliner();
  const all = pictures(6);
  const known = [0, 1, 2].map((i) => FakeOutliner.outline(i, i !== 2));
  const saved: number[] = [];
  const live = new LiveOutlines(outliner.real, { ...tap(), object: FakeOutliner.pick(0).object }, { onPicked: () => {}, onOutline: (i) => { saved.push(i); } }, { pictures: all.slice(0, 5), outlines: known });
  live.add(5, all[5]);
  await live.finish(6);
  // Picture 2 did not show the object, so the last one with it is picture 1.
  expect(outliner.calls).toEqual(['open tracker', 'go on after 1, lost 1', 'next 3', 'next 4', 'next 5']);
  expect(saved).toEqual([3, 4, 5]);
  expect(numbers(live.outlines)).toEqual([0, 1, null, 3, 4, 5]);
});

it('goes on with all of the object when more of it was found after a turn', () => {
  const [tapped, whole] = [FakeOutliner.pick(0).object, FakeOutliner.pick(3).object];
  const outlines = [0, 1, 2, 3, 4, 5].map((i) => ({ ...FakeOutliner.outline(i, i !== 5), ...(i === 3 && { instead: whole }) }));
  const shot = (index: number) => ({ index, picture: new Blob([]) });
  const far = takeUp(tapped, shot(0), [1, 2, 3, 4, 5], shot, outlines);
  expect([far.object, far.shot.index, far.after!.shots.map(({ index }) => index), far.after!.lost]).toEqual([whole, 3, [4], 1]);
  // Nothing after the picture where it was found: that one is all there is to go on from.
  const just = takeUp(tapped, shot(0), [1, 2, 3], shot, outlines);
  expect([just.object, just.shot.index, just.after!.shots, just.after!.lost]).toEqual([whole, 3, [], 0]);
  // Before the turn, and in the other direction, it is what was tapped.
  const before = takeUp(tapped, shot(0), [1, 2], shot, outlines);
  expect([before.object, before.shot.index, before.after!.shots.length]).toEqual([tapped, 0, 2]);
  expect(takeUp(tapped, shot(0), [], shot, outlines)).toEqual({ object: tapped, shot: shot(0), after: undefined });
});

it('goes on after a tap in a later picture, and leaves those before it to the build', async () => {
  const outliner = new FakeOutliner();
  const all = pictures(6);
  const object = FakeOutliner.pick(2).object;
  const known = [undefined, 1, 2, 3].map((i) => (i === undefined ? i : FakeOutliner.outline(i)));
  const live = new LiveOutlines(outliner.real, { ...tap(2), object }, { onPicked: () => {}, onOutline: () => {} }, { pictures: all.slice(0, 4), outlines: known });
  live.add(4, all[4]);
  live.add(5, all[5]);
  const cut = await cutOutObject(outliner.real, all, { ...tap(2), object }, { live, known });
  expect(outliner.calls).toEqual(['open tracker', 'go on after 3, lost 0', 'next 4', 'next 5', 'open tracker', 'go on after 1, lost 0', 'next 0']);
  expect(numbers(cut!.outlines)).toEqual([0, 1, 2, 3, 4, 5]);
});

it('goes on right after the tapped picture, and finds the object there when nobody knows it yet', async () => {
  const all = pictures(4);
  const film = async (object: Tap['object'], outlines: (Outline | undefined)[]) => {
    const outliner = new FakeOutliner();
    const live = new LiveOutlines(outliner.real, { ...tap(2), object }, { onPicked: () => {}, onOutline: () => {} }, { pictures: all.slice(0, 3), outlines });
    live.add(3, all[3]);
    await live.finish(4);
    return [outliner.calls, live.outlines[2]?.confidence, live.outlines[3]?.confidence];
  };
  const { object } = FakeOutliner.pick(2);
  expect(await film(object, [0, 1, 2].map((i) => FakeOutliner.outline(i)))).toEqual([['open tracker', 'begin 2', 'next 3'], 2, 3]);
  expect(await film(undefined, [])).toEqual([['open tracker', 'pick 2', 'begin 2', 'next 3'], 2, 3]);
});
