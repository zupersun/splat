import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FakeDocument } from '../build/fakeDocument';
import { FakeOutliner } from '../cutout/fakeOutliner';
import { ScanGone, ScanStore } from '../store/scanStore';
import { OtherShape } from './camera';
import type { Coverage } from './coverage';
import { FrameAnalyzer } from './frameAnalysis';
import { MAX_FRAMES } from './limits';
import { ScanSession } from './scanSession';
import type { Look } from './sides';

declare const setImmediate: (call: (done?: unknown) => void) => void;
const camera = { width: 108, height: 192, label: 'Back Camera' };

class FakeTrack extends EventTarget {
  readyState = 'live';
  muted = false;
  label = camera.label;
  stop() { this.readyState = 'ended'; }
}
class FakeStream {
  track = new FakeTrack();
  getTracks() { return [this.track]; }
  getVideoTracks() { return [this.track]; }
}
class FakeVideo {
  srcObject: unknown = null;
  videoWidth = camera.width;
  videoHeight = camera.height;
  private waiting = new Map<number, (now: number) => void>();
  private count = 0;
  async play() {}
  requestVideoFrameCallback(call: (now: number) => void) { this.waiting.set(++this.count, call); return this.count; }
  cancelVideoFrameCallback(id: number) { this.waiting.delete(id); }
  get loops() { return this.waiting.size; }
  frame() {
    const calls = [...this.waiting.values()];
    this.waiting.clear();
    for (const call of calls) call(performance.now());
  }
}
class FakeWorker {
  onmessage?: (event: { data: unknown }) => void;
  static asked: { aim: { afterPause?: boolean; tap?: unknown } }[] = [];
  static side = 0;
  static step = 10;
  /** Whether it can say what it worked out. */
  static leaves = false;
  terminate() {}
  postMessage(job: { aim: object; kind?: string }) {
    if (job.kind === 'leave' && FakeWorker.leaves) return queueMicrotask(() => this.onmessage?.({ data: { findings: {} } }));
    FakeWorker.asked.push(job);
    const side = (FakeWorker.side += FakeWorker.step);
    const look: Look = { side, heading: side, zero: 0, stayed: true, down: 30, stand: 0, unsure: false, round: false, known: false, guessed: false, flat: false, place: { x: 0.5, y: 0.5 } };
    queueMicrotask(() => this.onmessage?.({ data: { sightings: { n: 1 }, look } }));
  }
}

let page: FakeDocument;
let video: FakeVideo;
let streams: FakeStream[];
let listeners: Map<string, (event: object) => void>;
let store: ScanStore;
let said: string[];
let canFinish: boolean[];
let sights: string[];
let doubts: (string | null)[];
let turns: number[];
/** How far the pictures were turned on their way into a canvas, by its longer side. */
let drawn: { across: boolean; by: number }[];
let session: ScanSession;
let heading = 0;
let says: string;
/** The phone is held still, and sees the same all the time. */
let isHeld = false;
let seen: Uint8ClampedArray<ArrayBuffer> | undefined;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout'] });
  globalThis.indexedDB = new IDBFactory();
  heading = FakeWorker.side = 0;
  FakeWorker.step = 10;
  [turns, drawn] = [[], []];
  FakeWorker.leaves = false;
  [canFinish, sights] = [[], []];
  vi.stubGlobal('createImageBitmap', async () => ({ close() {} }));
  [streams, said, doubts, listeners, FakeWorker.asked] = [[], [], [], new Map(), []];
  page = new FakeDocument();
  const context = (canvas: { width: number; height: number }) => ({
    canvas, by: 0, save() {}, restore() { this.by = 0; }, translate() {}, rotate(by: number) { this.by = Math.round((by * 180) / Math.PI); },
    drawImage(_: unknown, _x: number, _y: number, width: number, height: number) { drawn.push({ across: width > height, by: this.by }); },
    getImageData: (_x: number, _y: number, width: number, height: number) => ({ width, height, data: (seen = isHeld && seen ? seen : Uint8ClampedArray.from({ length: width * height * 4 }, () => Math.random() * 255)) }),
  });
  const createElement = () => {
    const canvas = { width: 0, height: 0, getContext: () => context(canvas), toBlob: (done: (blob: Blob) => void) => done(new Blob(['picture'])) };
    return canvas;
  };
  vi.stubGlobal('document', Object.assign(page, { createElement }));
  vi.stubGlobal('Worker', FakeWorker);
  vi.stubGlobal('addEventListener', (name: string, call: () => void) => listeners.set(name, call));
  vi.stubGlobal('removeEventListener', (name: string) => listeners.delete(name));
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: async () => { streams.push(new FakeStream()); return streams.at(-1); } } });
  video = new FakeVideo();
  store = await ScanStore.open();
  session = await start();
});
afterEach(() => {
  session.finish();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const start = (earlier?: typeof camera) =>
  ScanSession.start(video as unknown as HTMLVideoElement, store, {
    onProgress: (_, progress) => (canFinish.push(progress.canFinish), (says = progress.say)), onHint: () => {}, onSight: (sight) => sights.push(sight), onOutline: () => {}, onDrift: () => {}, onTurned: (by) => turns.push(by), onDoubt: (doubt) => doubts.push(doubt),
    onPause: (reason, frames) => said.push(`paused ${reason} ${frames}`),
    onEnd: (reason, id, frames) => said.push(`ended ${reason} ${id} ${frames}`),
  }, earlier);
/** Lets storage and everything that waits for it catch up. It works with timers that are not faked. */
const settle = async () => { for (let i = 0; i < 60; i++) await new Promise((resolve) => setImmediate(resolve)); };
const begin = async (outliner?: FakeOutliner) => {
  session.still();
  await session.begin({ picture: 0, x: 0.5, y: 0.5, at: 1 }, outliner?.real);
};
/** The phone turns a little further for every picture. */
const film = async (pictures: number) => {
  for (let i = 0; i < pictures; i++) {
    listeners.get('deviceorientation')?.({ alpha: (heading += 7), beta: 60, gamma: 0 });
    vi.advanceTimersByTime(300);
    video.frame();
    await settle();
  }
};
const hold = async (seconds: number) => {
  isHeld = true;
  for (let i = 0; i < seconds; i++) {
    vi.advanceTimersByTime(1000);
    video.frame();
    await settle();
  }
  isHeld = false;
};
const leave = () => page.show(false);

it('pauses while the page is out of view, and goes on in the same scan', async () => {
  await begin();
  await film(6);
  const [{ id }] = await store.scans();
  const before = await store.countFrames(id);
  expect(before).toBeGreaterThan(4);
  leave();
  expect(said).toEqual([`paused interrupted ${before}`]);
  expect(streams[0].track.readyState).toBe('ended');

  await vi.advanceTimersByTimeAsync(600_000);
  page.show(true);
  expect(await session.resume()).toBe(true);
  expect(video.loops).toBe(1);
  await film(6);
  const frames = await store.frames(id);
  expect(streams).toHaveLength(2);
  expect(frames.length).toBeGreaterThan(before + 3);
  // The clock stood still, and the first picture says that there was a pause.
  expect(frames.at(-1)!.time).toBeLessThan(10_000);
  expect(frames.map(({ time }) => time)).toEqual([...frames.map(({ time }) => time)].sort((a, b) => a - b));
  expect(frames.flatMap(({ afterPause }, i) => (afterPause ? [i] : []))).toEqual([before]);
  expect(FakeWorker.asked.flatMap(({ aim }, i) => (aim.afterPause ? [i] : []))).toEqual([before]);
  expect((await store.scans()).map((scan) => scan.id)).toEqual([id]);
  session.finish();
  await settle();
  expect(said.at(-1)).toBe(`ended done ${id} ${frames.length}`);
});

it('never ends by itself, not even after a long pause', async () => {
  await begin();
  // Sides 10 degrees apart, so all of them are filmed by now.
  await film(37);
  // Nothing new for most of the time that it waits.
  FakeWorker.step = 0;
  await film(14);
  expect(said).toEqual([]);
  leave();
  await vi.advanceTimersByTimeAsync(600_000);
  page.show(true);
  await session.resume();
  await film(8);
  expect(said).toEqual([expect.stringMatching(/^paused/)]);
  await film(85);
  // Only the person ends it, however long nothing new comes.
  expect(said).toHaveLength(1);
  expect(canFinish.at(-1)).toBe(true);
});

/** Turns the phone, and the page and its picture with it. */
const turnPhone = (angle: number) => {
  vi.stubGlobal('orientation', angle);
  [['innerWidth', 390], ['innerHeight', 844]].forEach(([name, size]) => vi.stubGlobal(name as string, angle % 180 ? 1234 - Number(size) : size));
  [video.videoWidth, video.videoHeight] = angle % 180 ? [192, 108] : [108, 192];
};

it('films on when the phone is turned sideways, with pictures as they were before', async () => {
  await begin();
  await film(3);
  const [{ id }] = await store.scans();
  const before = await store.countFrames(id);
  turnPhone(90);
  drawn = [];
  await film(1);
  // Nobody knows yet which way up this one was.
  expect(drawn).toEqual([]);
  await film(6);
  expect(drawn.length).toBeGreaterThan(3);
  expect(drawn.every(({ across, by }) => across && by === 90)).toBe(true);
  turnPhone(-90);
  await film(5);
  turnPhone(0);
  await film(5);
  expect([said, turns, streams.length]).toEqual([[], [0, 90, 270, 0], 1]);
  const frames = await store.frames(id);
  expect(frames.length).toBeGreaterThan(before + 6);
  expect(new Set(frames.map(({ turned }) => turned ?? 0))).toEqual(new Set([0, 90, 270]));
  expect(frames.some(({ afterPause }) => afterPause)).toBe(false);
});

it('begins with a phone that is held sideways, and goes on with one held upright', async () => {
  session.finish();
  await settle();
  turnPhone(90);
  said = [];
  session = await start();
  expect(session.still()!.turned).toBe(90);
  await begin();
  await film(4);
  const [{ id, camera: kept }] = await store.scans();
  expect(kept).toMatchObject({ width: 108, height: 192 });
  expect((await store.frames(id))[0].turned).toBe(90);
  leave();
  turnPhone(0);
  page.show(true);
  expect(await session.resume()).toBe(true);
  await film(4);
  expect(turns).toEqual([90, 0]);
  expect(said).toEqual([expect.stringMatching(/^paused interrupted/)]);
});

it('pauses when the pictures have another size, and stays paused until they are as before', async () => {
  await begin();
  await film(3);
  [video.videoWidth, video.videoHeight] = [64, 48];
  await film(3);
  expect(said).toEqual([expect.stringMatching(/^paused changed/)]);
  const refused = session.resume().catch((error) => error);
  await settle();
  await vi.advanceTimersByTimeAsync(1100);
  expect(await refused).toBeInstanceOf(OtherShape);
  expect(streams[1].track.readyState).toBe('ended');
  [video.videoWidth, video.videoHeight] = [108, 192];
  expect(await session.resume()).toBe(true);
});

it('can be finished during a pause, with every picture so far', async () => {
  await begin();
  await film(5);
  leave();
  page.show(true);
  session.finish();
  await settle();
  const [{ id }] = await store.scans();
  expect(said.at(-1)).toBe(`ended done ${id} ${await store.countFrames(id)}`);
});

it('closes the outline model during a pause, and goes on where it stopped', async () => {
  const outliner = new FakeOutliner();
  await begin(outliner);
  await film(4);
  await settle();
  const [{ id }] = await store.scans();
  const pictures = await store.countFrames(id);
  outliner.calls = [];
  leave();
  page.show(true);
  await session.resume();
  await settle();
  await film(3);
  expect(outliner.calls.slice(0, 4)).toEqual(['close', 'open tracker', `go on after ${pictures - 1}, lost 0`, `next ${pictures}`]);
});

it('goes on with a scan from storage, after the phone threw the page away', async () => {
  await begin();
  await film(5);
  const [{ id }] = await store.scans();
  const before = await store.countFrames(id);
  leave(); // And then the page is gone.
  page.show(true);
  FakeWorker.asked = [];
  session = await start(camera);
  await session.goOn(id);
  await settle();
  // The guide sees the earlier pictures again.
  expect(FakeWorker.asked).toHaveLength(before);
  expect(FakeWorker.asked[0].aim.tap).toBeDefined();
  await film(4);
  const frames = await store.frames(id);
  expect(frames.length).toBeGreaterThan(before + 2);
  expect(frames[before].time).toBeGreaterThan(frames[before - 1].time);
});

/** Films all sides, and then goes on with the scan that had ended. */
const filmAllAndMore = async (outliner?: FakeOutliner) => {
  await begin(outliner);
  await film(37);
  session.finish();
  await settle();
  expect(said).toEqual([expect.stringMatching(/^ended done/)]);
  const [{ id }] = await store.scans();
  const before = await store.countFrames(id);
  [said, canFinish] = [[], []];
  FakeWorker.asked = [];
  await vi.advanceTimersByTimeAsync(60_000);
  FakeWorker.side = 0;
  session = await start(camera);
  await session.goOn(id, outliner?.real);
  await settle();
  return { id, before };
};

it('may not be finished when somebody films more for a scan that had ended, until they showed something', async () => {
  const { before, id } = await filmAllAndMore();
  // Over sides from before, for longer than any patience.
  await film(1);
  expect(says).toBe('more');
  await hold(60);
  expect(canFinish.at(-1)).toBe(false);
  FakeWorker.step = 10;
  await film(16);
  await hold(12);
  expect(canFinish.at(-1)).toBe(true);
  session.finish();
  await settle();
  const frames = await store.frames(id);
  expect(frames.length).toBeLessThan(130);
  expect(frames.flatMap(({ afterPause }, i) => (afterPause ? [i] : []))).toEqual([before]);
});

it('can be finished at once after one more picture, and without any', async () => {
  const { id, before } = await filmAllAndMore();
  session.finish();
  await settle();
  expect(said).toEqual([`ended done ${id} ${before}`]);
  session = await start(camera);
  await session.goOn(id);
  await film(3);
  const { length } = await store.frames(id);
  expect(length).toBeGreaterThan(before);
  session.finish();
  await settle();
  expect(said.at(-1)).toBe(`ended done ${id} ${length}`);
});

it('shows the guide the earlier pictures with the landmarks and outlines that were found then', async () => {
  const outliner = new FakeOutliner();
  const { before } = await filmAllAndMore(outliner);
  const asked = FakeWorker.asked.filter(({ aim }) => aim) as unknown as { ahead?: unknown; aim: { picture: number; outlined: { picture: number }[] } }[];
  expect(asked).toHaveLength(before);
  // The scan ended before the last one was looked at.
  expect(asked.slice(0, -1).every(({ ahead }) => ahead)).toBe(true);
  expect(asked.map(({ aim }) => aim.outlined.map(({ picture }) => picture))).toEqual(asked.map((_, i) => [i]));
  await film(4);
  expect(outliner.calls.findIndex((call) => call === `next ${before}`)).toBeGreaterThan(outliner.calls.findIndex((call) => /^go on after/.test(call)));
});

it('spares the guide the earlier pictures when it had finished with them, and counts their sides all the same', async () => {
  FakeWorker.leaves = true;
  const add = vi.spyOn((await import('./coverage')).Coverage.prototype, 'add');
  const { before } = await filmAllAndMore();
  const looks = add.mock.calls.map(([look, , picture]) => ({ side: look.side, picture }));
  add.mockRestore();
  const again = looks.slice(looks.findLastIndex(({ picture }) => picture === 0));
  const pictures = looks.slice(0, looks.length - again.length);
  // The last one may only have been looked at after the end.
  expect(again.slice(0, pictures.length)).toEqual(pictures);
  expect(again.at(-1)!.picture).toBe(before - 1);
  const jobs = FakeWorker.asked as { kind?: string }[];
  expect(jobs.filter(({ kind }) => kind === 'sightings').length).toBeLessThan(2);
  expect(jobs.filter(({ kind }) => kind === 'take up')).toHaveLength(1);
  await film(1);
  expect(says).toBe('more');
  await hold(60);
  expect(said).toEqual([]);
});

it('tells the guide when the earlier pictures were taken, though they come all at once', async () => {
  await begin();
  const [{ id }] = await store.scans();
  await film(1);
  session.finish();
  await settle();
  for (let i = 0; i < 25; i++) await store.addFrame(id, i, { image: new Blob(['picture']), time: i * 1000, focus: 1 });
  session = await start(camera);
  const { coverage } = session as unknown as { coverage: Coverage };
  const add = vi.spyOn(coverage, 'add');
  await session.goOn(id);
  await settle();
  const times = add.mock.calls.map(([, now]) => now);
  expect(times.map((time) => time - times[0])).toEqual(times.map((_, i) => i * 1000));
  expect(times).toHaveLength(25);
  expect(add.mock.calls.map(([, , picture]) => picture)).toEqual(times.map((_, i) => i));
});

it('saves a picture again when the phone dropped it', async () => {
  await begin();
  const save = vi.spyOn(store, 'addFrame').mockRejectedValueOnce(new DOMException('', 'AbortError'));
  await film(3);
  const [{ id }] = await store.scans();
  expect(save.mock.calls.length).toBe((await store.countFrames(id)));
  expect(said).toEqual([]);
});

it('gives up earlier scans for space only once this one can be built', async () => {
  const full = () => new DOMException('', 'QuotaExceededError');
  const last = await store.createScan(camera);
  await begin();
  await film(22);
  vi.spyOn(store, 'addFrame').mockRejectedValueOnce(new DOMException('', 'AbortError'));
  await film(2);
  expect(await store.has(last)).toBe(true);
  vi.spyOn(store, 'addFrame').mockRejectedValueOnce(full());
  await film(2);
  expect(await store.has(last)).toBe(false);
  expect(said).toEqual([]);
});

it('does not touch earlier scans for lack of space while there is not enough to build', async () => {
  const last = await store.createScan(camera);
  await begin();
  await film(3);
  vi.spyOn(store, 'addFrame').mockRejectedValue(new DOMException('', 'QuotaExceededError'));
  await film(2);
  expect(said).toEqual([]);
  expect(await store.has(last)).toBe(true);
});

it('says so when another tab deleted the scan', async () => {
  await begin();
  await film(2);
  await store.remove((await store.scans()).map(({ id }) => id));
  await film(2);
  expect(said).toEqual([expect.stringMatching(/^ended gone/)]);
  await expect(store.saveProgress(1, {})).rejects.toBeInstanceOf(ScanGone);
});

it('is simply over when it is interrupted before filming', async () => {
  leave();
  await settle();
  expect(said).toEqual(['ended interrupted undefined 0']);
});

it('writes nothing when it is stopped before the first picture is there', async () => {
  session.still();
  const begun = session.begin({ picture: 0, x: 0.5, y: 0.5 });
  session.finish();
  await begun;
  await settle();
  expect(await store.scans()).toEqual([]);
  expect(said).toEqual(['ended done undefined 0']);
});

it('pauses when something else takes the camera, but not for a blink', async () => {
  await begin();
  const { track } = streams[0];
  const mute = async (muted: boolean) => {
    track.muted = muted;
    if (muted) track.dispatchEvent(new Event('mute'));
    await vi.advanceTimersByTimeAsync(500);
  };
  await mute(true);
  await mute(false);
  await mute(false);
  expect(said).toEqual([]);
  await mute(true);
  await mute(true);
  expect(said).toEqual(['paused interrupted 1']);
});

it('takes back a warning about the border when no outline comes any more, whether the model fell behind or gave up', async () => {
  for (const gaveUp of [false, true]) {
    doubts = [];
    session.finish();
    await settle();
    session = await start();
    const outliner = new FakeOutliner();
    let stuck = false;
    const next = outliner.next;
    outliner.next = async (shot) => {
      if (stuck) {
        if (gaveUp) throw new Error('out of memory');
        await new Promise(() => {});
      }
      return next(shot);
    };
    outliner.hidden = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
    await begin(outliner);
    await film(5);
    expect(doubts).toEqual(['lost']);
    stuck = true;
    await film(6);
    expect(doubts, gaveUp ? 'gave up' : 'behind').toEqual(['lost', null]);
  }
});

it('tells the guide where the outlines found the object', async () => {
  await begin(new FakeOutliner());
  await film(5);
  // The other workers are not told about an aim.
  const told = FakeWorker.asked.flatMap(({ aim }) => (aim as { outlined: { picture: number }[] } | undefined)?.outlined ?? []).map(({ picture }) => picture);
  expect(told.slice(0, 3)).toEqual([0, 1, 2]);
});

it('says how the phone is turned when that changed since the tap, however slow storage is', async () => {
  session.still();
  turnPhone(90);
  const create = store.createScan.bind(store);
  store.createScan = async (...given: Parameters<typeof create>) => {
    const id = await create(...given);
    vi.advanceTimersByTime(450);
    return id;
  };
  await session.begin({ picture: 0, x: 0.5, y: 0.5, at: 1 });
  await film(8);
  expect(turns.at(-1)).toBe(90);
});

it('takes no more pictures than a phone can build from, and goes on until the person is done', async () => {
  await begin(new FakeOutliner());
  await film(10);
  expect(canFinish.at(-1)).toBe(false);
  // Fewer and fewer are taken as the room for them runs out.
  await film(320);
  expect(said).toEqual([]);
  expect(canFinish.at(-1)).toBe(true);
  // Once it was offered it stays.
  expect(canFinish.slice(canFinish.indexOf(true)).every(Boolean)).toBe(true);
  session.finish();
  await settle();
  expect(said).toEqual([expect.stringMatching(/^ended done \d+ 130$/)]);
});

it('has the cameras looked for as soon as there is no room for another picture, whatever was filmed', async () => {
  FakeWorker.step = 0; // The guide thinks that the phone never went around.
  await begin(new FakeOutliner());
  const looked = () => (FakeWorker.asked as { kind?: string; turns?: unknown[] }[]).flatMap(({ kind, turns: all }) => (kind === 'perhaps all' ? [all!.length] : []));
  await film(100);
  expect(looked()).toEqual([]);
  await film(260);
  expect(looked()).toEqual([MAX_FRAMES]);
});

it('closes the outline model once no other picture can come, but not before the last one has its outline', async () => {
  const outliner = new FakeOutliner();
  await begin(outliner);
  await film(100);
  expect(outliner.calls).not.toContain('close');
  await film(260);
  expect(outliner.calls.slice(-2)).toEqual([`next ${MAX_FRAMES - 1}`, 'close']);
  expect(outliner.calls.filter((call) => call === 'close')).toHaveLength(1);
});

it('takes no pictures while the phone is swung too fast to see anything', async () => {
  await begin(new FakeOutliner());
  await film(4);
  const [{ id }] = await store.scans();
  const blocks = Array.from({ length: 16 }, () => ({ dx: 1, dy: 0 }));
  const analyze = vi.spyOn(FrameAnalyzer.prototype, 'analyze').mockReturnValue({ brightness: 0.5, texturedFraction: 1, focus: 1, blocks });
  await film(6);
  const before = await store.countFrames(id);
  await film(6);
  expect(await store.countFrames(id)).toBe(before);
  analyze.mockRestore();
  await film(10);
  expect(await store.countFrames(id)).toBeGreaterThan(before + 3);
});

it('goes on filming when the browser has no room for more pictures', async () => {
  await begin();
  await film(4);
  const [{ id }] = await store.scans();
  vi.spyOn(store, 'addFrame').mockRejectedValue(new DOMException('full', 'QuotaExceededError'));
  await film(8);
  expect(said).toEqual([]);
  session.finish();
  await settle();
  const frames = await store.frames(id);
  expect(frames.length).toBeGreaterThan(9);
  expect(said).toEqual([`ended done ${id} ${frames.length}`]);
  expect(frames.every(({ time }, i) => !i || time > frames[i - 1].time)).toBe(true);
});

it('says that the object is out of view though the phone is held still, and that it is back', async () => {
  const outliner = new FakeOutliner();
  outliner.hidden = Array.from({ length: 12 }, (_, i) => i + 1);
  await begin(outliner);
  expect(sights).toEqual(['looking']);
  seen = undefined; // It points at the floor by now.
  await hold(8);
  expect(sights).toEqual(['looking', 'gone']);
  const [{ id }] = await store.scans();
  // Kept only to ask the model.
  expect(await store.countFrames(id)).toBeLessThan(7);
  outliner.hidden = [];
  await film(3);
  expect(sights).toEqual(['looking', 'gone', 'seen']);
  leave();
  page.show(true);
  await session.resume();
  await hold(3);
  expect(sights.slice(3)).toEqual(['looking', 'seen']);
});

it('takes the object to be in view when nothing can tell', async () => {
  await begin();
  await film(2);
  expect(sights).toEqual(['looking', 'seen']);
});

it('notes that it films, so that a page that was thrown away can offer to go on', async () => {
  await begin();
  await film(3);
  const [{ id }] = await store.scans();
  expect((await store.progress(id)).isFilming).toBe(true);
});
