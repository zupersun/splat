import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FakeDocument } from '../build/fakeDocument';
import { DownloadProblem } from '../problems';
import type { Message, Question } from './cutout.worker';

let arriving: () => Promise<void>;
vi.mock('./files', async (original) => ({ ...(await original<typeof import('./files')>()), fetchAhead: () => arriving() }));

class FakeWorker {
  static all: FakeWorker[] = [];
  onmessage!: (event: { data: Message }) => void;
  onerror!: (event: { message?: string }) => void;
  asked: Question[] = [];
  terminate = vi.fn();
  constructor() { FakeWorker.all.push(this); }
  postMessage(question: Question) { this.asked.push(question); }
  say(data: Message) { this.onmessage({ data }); }
  answer(answer: unknown = null) { this.say({ type: 'answer', answer } as Message); }
}
const shot = (index: number) => ({ index, picture: new Blob([String(index)]) });
let page: FakeDocument;
let Outliner: typeof import('./outliner').Outliner;
let SILENCE_MS: number;

beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  FakeWorker.all = [];
  arriving = async () => {};
  page = new FakeDocument();
  vi.stubGlobal('document', page);
  vi.stubGlobal('location', { href: 'https://example.com/scan' });
  vi.stubGlobal('Worker', FakeWorker);
  ({ Outliner, SILENCE_MS } = await import('./outliner'));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function opened() {
  const outliner = new Outliner();
  const open = outliner.open('tracker');
  await vi.waitFor(() => expect(FakeWorker.all).toHaveLength(1));
  FakeWorker.all[0].answer();
  await open;
  return { outliner, worker: FakeWorker.all[0] };
}

it('opens the model once, however many ask for it', async () => {
  const { outliner, worker } = await opened();
  await outliner.open('tracker without graphics chip');
  expect(FakeWorker.all).toEqual([worker]);
  expect(worker.asked).toHaveLength(1);
});

it('gives every question its own answer', async () => {
  const { outliner, worker } = await opened();
  const answers = Promise.all([outliner.next(shot(1)), outliner.pick(shot(0), { x: 0, y: 0 }), outliner.next(shot(2))]);
  worker.answer('first');
  worker.say({ type: 'alive' });
  worker.answer(null);
  worker.answer('third');
  expect(await answers).toEqual(['first', null, 'third']);
});

it('gives up on a model that has gone silent, and can open another', async () => {
  const { outliner, worker } = await opened();
  const answer = outliner.next(shot(1));
  answer.catch(() => {});
  await vi.advanceTimersByTimeAsync(SILENCE_MS - 1000);
  worker.say({ type: 'alive' });
  await vi.advanceTimersByTimeAsync(SILENCE_MS - 1000);
  expect(worker.terminate).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(2000);
  await expect(answer).rejects.toThrow('stopped responding');
  expect(worker.terminate).toHaveBeenCalled();
  void outliner.open('tracker').catch(() => {});
  await vi.advanceTimersByTimeAsync(0);
  expect(FakeWorker.all).toHaveLength(2);
});

it('does not take silence for death while the page is hidden, or while nothing was asked', async () => {
  const { outliner, worker } = await opened();
  await vi.advanceTimersByTimeAsync(3 * SILENCE_MS);
  void outliner.next(shot(1));
  page.show(false);
  await vi.advanceTimersByTimeAsync(3 * SILENCE_MS);
  expect(worker.terminate).not.toHaveBeenCalled();
});

it('says when the files did not arrive, and tries again when asked again', async () => {
  arriving = () => Promise.reject(new DownloadProblem('offline'));
  const outliner = new Outliner();
  await expect(outliner.open('tracker')).rejects.toThrow('offline');
  arriving = async () => {};
  const again = outliner.open('tracker');
  await vi.waitFor(() => expect(FakeWorker.all).toHaveLength(1));
  FakeWorker.all[0].answer();
  expect(await again).toBe('tracker');
});

it('does not start a worker after it was closed while the files were arriving', async () => {
  let arrive = () => {};
  arriving = () => new Promise((resolve) => { arrive = resolve; });
  const outliner = new Outliner();
  const open = outliner.open('tracker');
  outliner.close();
  arrive();
  await expect(open).rejects.toThrow('closed');
  expect(FakeWorker.all).toEqual([]);
});

it('closes by itself once it is no longer wanted, but not while somebody holds on to it', async () => {
  const { outliner, worker } = await opened();
  const release = outliner.hold();
  outliner.keepOpen = false;
  const answer = outliner.pick(shot(0), { x: 0, y: 0 });
  worker.answer(null);
  expect(await answer).toBeNull();
  expect(worker.terminate).not.toHaveBeenCalled();
  release();
  expect(worker.terminate).toHaveBeenCalled();
});

it('answers what was asked before it closes', async () => {
  const { outliner, worker } = await opened();
  const answer = outliner.next(shot(1));
  outliner.keepOpen = false;
  expect(worker.terminate).not.toHaveBeenCalled();
  worker.answer('last');
  expect(await answer).toBe('last');
  expect(worker.terminate).toHaveBeenCalled();
});
