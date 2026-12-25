import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DownloadProblem, ScanProblem } from '../problems';
import { FakeDocument } from './fakeDocument';
import type { Job } from './object.worker';
import { QUIET_MS, runJob } from './runJob';

class FakeWorker {
  static last: FakeWorker;
  onmessage: (event: { data: unknown }) => void = () => {};
  onerror: (event: { message?: string }) => void = () => {};
  postMessage = vi.fn();
  terminate = vi.fn();
  constructor() {
    FakeWorker.last = this;
  }
  say(data: unknown) {
    this.onmessage({ data });
  }
}

const job = { kind: 'solve' } as Job;
let page: FakeDocument;

beforeEach(() => {
  vi.useFakeTimers();
  page = new FakeDocument();
  vi.stubGlobal('document', page);
  vi.stubGlobal('Worker', FakeWorker);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('passes on progress and the answer, then ends the worker', async () => {
  const progress = vi.fn();
  const running = runJob(job, new AbortController().signal, progress);
  FakeWorker.last.say({ type: 'progress', step: 'placing', share: 0.5 });
  FakeWorker.last.say({ type: 'solved' });
  expect(await running).toEqual({ type: 'solved' });
  expect(progress).toHaveBeenCalledWith('placing', 0.5);
  expect(FakeWorker.last.terminate).toHaveBeenCalledOnce();
});

it('tells a problem with the scan from a fault and from a failed download', async () => {
  const failing = async (event: (worker: FakeWorker) => void) => {
    const running = runJob(job, new AbortController().signal, () => {}).catch((error: unknown) => error);
    event(FakeWorker.last);
    return running;
  };
  expect(await failing((w) => w.say({ type: 'failed', message: 'Too few', aboutScan: true }))).toBeInstanceOf(ScanProblem);
  expect(await failing((w) => w.say({ type: 'failed', message: 'Oops', aboutScan: false }))).not.toBeInstanceOf(ScanProblem);
  expect(await failing((w) => w.onerror({}))).toBeInstanceOf(DownloadProblem);
  expect(await failing((w) => w.onerror({ message: 'Oops' }))).not.toBeInstanceOf(DownloadProblem);
});

it('gives up on a silent worker, but not while the page is hidden', async () => {
  const failed = vi.fn();
  const running = runJob(job, new AbortController().signal, () => {}).catch(failed);
  page.show(false);
  await vi.advanceTimersByTimeAsync(QUIET_MS * 3);
  expect(failed).not.toHaveBeenCalled();
  page.show(true);
  await vi.advanceTimersByTimeAsync(QUIET_MS - 1);
  expect(failed).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  await running;
  expect(failed).toHaveBeenCalledOnce();
  expect(FakeWorker.last.terminate).toHaveBeenCalledOnce();
});

it('ends the worker when the person stops the build', async () => {
  const stop = new AbortController();
  const running = runJob(job, stop.signal, () => {});
  stop.abort(new Error('Stopped'));
  await expect(running).rejects.toThrow('Stopped');
  expect(FakeWorker.last.terminate).toHaveBeenCalledOnce();
});
