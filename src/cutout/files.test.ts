import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DownloadProblem } from '../problems';
import { fetchAhead, STALLED_MS } from './files';

const FILES = { loader: 'loader.js', program: 'program.wasm', model: 'model.task' };
let shelf: Map<string, ArrayBuffer>;
beforeEach(() => {
  shelf = new Map();
  vi.stubGlobal('caches', { open: async () => ({ match: async (url: string) => shelf.get(url), put: async (url: string, response: Response) => void shelf.set(url, await response.arrayBuffer()) }) });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** Sends `parts` parts of 100 bytes, and stops there unless `whole`. */
function sending(parts: number, whole: boolean): Response {
  let sent = 0;
  const body = new ReadableStream({
    async pull(to) {
      if (sent++ < parts) to.enqueue(new Uint8Array(100));
      else if (whole) to.close();
      else await new Promise(() => {});
    },
  });
  return new Response(body, { headers: { 'content-length': '400' } });
}

it('keeps the model on the phone, and tells how far it is', async () => {
  vi.stubGlobal('fetch', async () => sending(4, true));
  const shares: number[] = [];
  await fetchAhead('/files/', FILES, (share) => shares.push(share));
  expect(shelf.get('/files/model.task')?.byteLength).toBe(400);
  expect(shares.at(-1)).toBe(1);
  expect(shares.some((share) => share > 0 && share < 1)).toBe(true);
});

it('does not fetch a model that is already there', async () => {
  shelf.set('/files/model.task', new ArrayBuffer(4));
  const asked: string[] = [];
  vi.stubGlobal('fetch', async (url: string) => (asked.push(url), sending(1, true)));
  await fetchAhead('/files/', FILES);
  expect(asked.sort()).toEqual(['/files/loader.js', '/files/program.wasm']);
});

it.each([
  ['there is no connection', async () => Promise.reject(new TypeError('Load failed'))],
  ['the file is not there', async () => new Response('', { status: 404 })],
])('says so when %s', async (_, answer) => {
  vi.stubGlobal('fetch', answer);
  await expect(fetchAhead('/files/', FILES)).rejects.toBeInstanceOf(DownloadProblem);
});

it('gives up on a download that has stopped', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', async () => sending(2, false));
  const failed = expect(fetchAhead('/files/', FILES)).rejects.toBeInstanceOf(DownloadProblem);
  await vi.advanceTimersByTimeAsync(STALLED_MS * 2);
  await failed;
});
