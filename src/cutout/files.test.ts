import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DownloadProblem } from '../problems';
// @ts-expect-error It is plain JavaScript, for Node.
import { pack } from './browser/pack.mjs';
import { fetchAhead, fetchWhole, openModel, PATIENCE_MS, QUIET_MS } from './files';

const FILES = { loader: 'loader.js', program: 'program.wasm', model: 'model.task', bytes: 5000, parts: 2 };
const MODEL = Uint8Array.from({ length: 5000 }, (_, i) => (i * i) % 251);
const PARTS: Uint8Array<ArrayBuffer>[] = pack(MODEL, 2);
/** What the server has: the two parts of the model, and anything else. */
const serve = async (url: string) => {
  const part = /packed(\d)$/.exec(url);
  return part ? new Response(PARTS[Number(part[1]) - 1], { headers: { 'content-length': String(PARTS[0].length) } }) : sending(4, true);
};
let shelf: Map<string, ArrayBuffer>;
beforeEach(() => {
  shelf = new Map();
  vi.stubGlobal('caches', { open: async () => ({ match: async (url: string) => shelf.get(url), put: async (url: string, response: Response) => void shelf.set(url, await response.arrayBuffer()), delete: async (url: string) => shelf.delete(url) }) });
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

it('keeps the model on the phone as it was before packing, and tells how far it is', async () => {
  vi.stubGlobal('fetch', serve);
  const shares: number[] = [];
  await fetchAhead('/files/', FILES, (share) => shares.push(share));
  expect(new Uint8Array(shelf.get('/files/model.task')!)).toEqual(MODEL);
  expect(shares.at(-1)).toBe(1);
  expect(shares.some((share) => share > 0 && share < 1)).toBe(true);
});

it('says that the model is on its way when the server does not say how long it is', async () => {
  vi.stubGlobal('fetch', async (url: string) => (url.endsWith('packed2') ? new Promise(() => {}) : new Response((await serve(url)).body)));
  await new Promise<void>((resolve) => void fetchAhead('/files/', FILES, () => resolve()));
});

it('fetches the model when it is opened and the phone keeps nothing', async () => {
  vi.stubGlobal('caches', { open: async () => Promise.reject(new Error('private browsing')) });
  vi.stubGlobal('fetch', serve);
  const reader = await openModel('/files/', FILES, () => {});
  const got: number[] = [];
  for (let part = await reader.read(); !part.done; part = await reader.read()) got.push(...part.value);
  expect(Uint8Array.from(got)).toEqual(MODEL);
});

it('does not fetch a model that is already there', async () => {
  shelf.set('/files/model.task', new ArrayBuffer(4));
  const asked: string[] = [];
  vi.stubGlobal('fetch', async (url: string) => (asked.push(url), sending(1, true)));
  await fetchAhead('/files/', FILES);
  expect(asked.sort()).toEqual(['/files/loader.js', '/files/program.wasm']);
});

it.each([['shorter', 4000], ['longer', 6000]])('throws away a kept model that is %s than it should be, so that the next try fetches it', async (_, length) => {
  shelf.set('/files/model.task', new ArrayBuffer(length));
  vi.stubGlobal('caches', { open: async () => ({ match: async (url: string) => shelf.has(url) ? new Response(shelf.get(url)) : undefined, delete: async (url: string) => shelf.delete(url) }) });
  vi.stubGlobal('fetch', serve);
  const all = async () => {
    const reader = await openModel('/files/', FILES, () => {});
    const got: number[] = [];
    for (let part = await reader.read(); !part.done; part = await reader.read()) got.push(...part.value);
    return Uint8Array.from(got);
  };
  await expect(all()).rejects.toBeInstanceOf(DownloadProblem);
  expect(await all()).toEqual(MODEL);
});

it('says so at once when the file is not there', async () => {
  vi.stubGlobal('fetch', async () => new Response('', { status: 404 }));
  await expect(fetchAhead('/files/', FILES)).rejects.toBeInstanceOf(DownloadProblem);
});

it.each([
  ['there is no connection', async () => Promise.reject(new TypeError('Load failed'))],
  ['nothing arrives any more', async () => sending(0, false)],
])('gives up only after a long time when %s', async (_, answer) => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', answer);
  let failed = false;
  const ended = fetchAhead('/files/', FILES).catch((error) => {
    failed = true;
    return error;
  });
  await vi.advanceTimersByTimeAsync(PATIENCE_MS * 0.9);
  expect(failed).toBe(false);
  await vi.advanceTimersByTimeAsync(PATIENCE_MS);
  expect(await ended).toBeInstanceOf(DownloadProblem);
});

it('tries again when the connection was gone for a while', async () => {
  vi.useFakeTimers();
  let tries = 0;
  vi.stubGlobal('fetch', async () => (++tries < 4 ? sending(2, false) : sending(4, true)));
  let done = false;
  void fetchWhole('/files/loader.js').then(() => (done = true));
  await vi.advanceTimersByTimeAsync(QUIET_MS * 6);
  expect(done).toBe(true);
});

it('goes on with a model where it stopped', async () => {
  vi.useFakeTimers();
  const asked: string[] = [];
  vi.stubGlobal('fetch', async (url: string, { headers }: RequestInit) => {
    if (!url.endsWith('packed1')) return serve(url);
    const range = new Headers(headers).get('range');
    asked.push(range ?? 'all');
    const from = range ? Number(/\d+/.exec(range)![0]) : 0;
    const body = new ReadableStream({
      start(to) {
        to.enqueue(PARTS[0].slice(from, from ? undefined : 100));
        if (from) to.close();
      },
    });
    return new Response(body, { status: from ? 206 : 200 });
  });
  const kept = fetchAhead('/files/', FILES);
  await vi.advanceTimersByTimeAsync(QUIET_MS * 3);
  vi.useRealTimers();
  await kept;
  expect(asked).toEqual(['all', 'bytes=100-']);
  expect(new Uint8Array(shelf.get('/files/model.task')!)).toEqual(MODEL);
});
