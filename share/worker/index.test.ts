import { beforeEach, expect, it, vi } from 'vitest';
import { FakeKv } from '../test/fakeKv.ts';
import { jpeg, spz } from '../test/files.ts';
import { LARGEST_OBJECT } from './checkUpload.ts';
import { LIFETIME } from './ids.ts';
import { createWorker, type Env } from './index.ts';
import { PER_ADDRESS, PER_DAY } from './limits.ts';

const HERE = 'https://share.test';
const PAGE = 'https://page.test';
const ADMIN = 'an admin secret for the tests';
const SHELL = '<!doctype html><html><head><!--head--><script type="module" src="/assets/shell.js"></script><link rel="stylesheet" href="/assets/shell.css"></head><body><!--body--></body></html>';

let now: number;
let kv: FakeKv;
let env: Env;
let worker: ReturnType<typeof createWorker>;
let secrets: number;

beforeEach(() => {
  now = Date.UTC(2026, 11, 25, 9);
  kv = new FakeKv(() => now);
  env = { SPLATS: kv.place(), ASSETS: { fetch: async () => new Response(SHELL) }, PAGES: `${PAGE} https://other.test`, ADMIN_SECRET: ADMIN };
  worker = createWorker();
  secrets = 0;
});

const ask = (path: string, init: RequestInit = {}, at = env) => worker.fetch(new Request(HERE + path, init), at, undefined, now);
const secret = (n = ++secrets) => n.toString(16).padStart(32, '0');

interface Upload {
  key?: string;
  poster?: Uint8Array<ArrayBuffer>;
  object?: Uint8Array<ArrayBuffer>;
  address?: string;
  headers?: Record<string, string>;
  query?: string;
  at?: Env;
}
async function upload({ key = secret(), poster = jpeg(), object = spz(), address = '192.0.2.1', headers = {}, query, at }: Upload = {}) {
  const body = new Blob([poster, object]);
  const response = await ask(
    `/api/objects?${query ?? `poster=${poster.length}&view=1,0.5,2&fit=2`}`,
    { method: 'POST', body, headers: { Origin: PAGE, Authorization: `Bearer ${key}`, 'Content-Length': String(body.size), 'CF-Connecting-IP': address, ...headers } },
    at,
  );
  return { status: response.status, response, key, ...((await response.json()) as { id: string; url: string; until: number; problem?: string }) };
}
const remove = (id: string, key: string, at?: Env) => ask(`/api/objects/${id}`, { method: 'DELETE', headers: { Origin: PAGE, Authorization: `Bearer ${key}` } }, at);

it('keeps an object and gives back the same bytes', async () => {
  const [poster, object] = [jpeg(), spz()];
  const { status, id, url, until } = await upload({ poster, object });
  expect(status).toBe(200);
  expect(url).toBe(`${HERE}/s/${id}`);
  expect(until - now).toBeGreaterThan(LIFETIME - 60_000);
  const got = await ask(`/s/${id}.spz`);
  expect(new Uint8Array(await got.arrayBuffer())).toEqual(object);
  expect(got.headers.get('Content-Type')).toBe('application/octet-stream');
  expect(got.headers.get('Content-Disposition')).toMatch(/^attachment/);
  const picture = await ask(`/s/${id}.jpg`);
  expect(new Uint8Array(await picture.arrayBuffer())).toEqual(poster);
  expect(picture.headers.get('Content-Type')).toBe('image/jpeg');
  for (const response of [got, picture]) expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
});

it('has the preview of that object in the page itself, for every visitor', async () => {
  const { id } = await upload();
  for (const agent of ['Mozilla/5.0', 'facebookexternalhit/1.1']) {
    const response = await ask(`/s/${id}`, { headers: { 'User-Agent': agent } });
    const page = await response.text();
    expect(response.status).toBe(200);
    expect(page).toContain(`<meta property="og:image" content="${HERE}/s/${id}.jpg" />`);
    expect(page).toContain('<meta property="og:title"');
    expect(page).toContain('Here until 1 January 2027');
    expect(page).toContain(`<img class="poster fit-2" src="/s/${id}.jpg"`);
    expect(page).toContain('data-view="1,0.5,2"');
    expect(page).toContain('src="/assets/shell.js"');
    expect(response.headers.get('Content-Security-Policy')).toContain("frame-ancestors 'none'");
  }
  const head = await ask(`/s/${id}`, { method: 'HEAD' });
  expect([head.status, await head.text()]).toEqual([200, '']);
});

it('takes uploads only from its own pages', async () => {
  expect(await upload({ headers: { Origin: 'https://evil.test' } })).toMatchObject({ status: 403, problem: 'notAllowed' });
  const { response } = await upload({ headers: { Origin: 'https://evil.test' } });
  expect(response.headers.get('Access-Control-Allow-Origin')).toBe(null);
  const asked = await ask('/api/objects', { method: 'OPTIONS', headers: { Origin: PAGE } });
  expect(asked.headers.get('Access-Control-Allow-Origin')).toBe(PAGE);
  expect(asked.headers.get('Access-Control-Allow-Headers')).toContain('Authorization');
  expect(kv.entries.size).toBe(0);
});

it('refuses what is too large, whatever its size is said to be', async () => {
  const large = new Uint8Array(LARGEST_OBJECT + 700_000);
  expect(await upload({ object: large })).toMatchObject({ status: 413, problem: 'tooLarge' });
  // Announced as small, and then more keeps coming.
  let sent = 0;
  const endless = new ReadableStream({
    pull(controller) {
      sent += 64_000;
      controller.enqueue(new Uint8Array(64_000));
    },
  });
  const headers = { Origin: PAGE, Authorization: `Bearer ${secret()}`, 'Content-Length': '100000' };
  const response = await ask('/api/objects?poster=2000', { method: 'POST', body: endless, headers, duplex: 'half' } as RequestInit);
  expect(response.status).toBe(413);
  expect(sent).toBeLessThan(500_000);
  expect(kv.used.lists).toBe(0);
});

it('refuses other files, wrong sizes and wrong views', async () => {
  const text = new TextEncoder().encode('<script>alert(1)</script>'.repeat(100));
  expect(await upload({ object: text })).toMatchObject({ status: 415, problem: 'notAnObject' });
  expect(await upload({ poster: text })).toMatchObject({ status: 415, problem: 'notAnObject' });
  expect(await upload({ query: 'poster=1' })).toMatchObject({ problem: 'notAnObject' });
  for (const query of ['', 'poster=-1', 'poster=x', 'poster=2000&view=1,2', 'poster=2000&view=1,2,"><script>', 'poster=2000&view=1,2,Infinity', 'poster=2000&fit=4', 'poster=2000&fit="']) {
    expect(await upload({ query }), query).toMatchObject({ status: 400, problem: 'broken' });
  }
  expect(await upload({ key: 'short' })).toMatchObject({ status: 400, problem: 'broken' });
  expect(await upload({ headers: { 'Content-Length': '99999' } })).toMatchObject({ status: 400, problem: 'broken' });
  expect(kv.entries.size).toBe(0);
});

it('gives the same link when the same upload comes twice', async () => {
  const key = secret();
  const first = await upload({ key });
  now += 180_000;
  expect((await upload({ key })).id).toBe(first.id);
  expect(kv.used.writes).toBe(2);
});

it('lets only the sharer delete, and says so to visitors', async () => {
  const { id, key } = await upload();
  now += 2000;
  expect((await remove(id, secret())).status).toBe(403);
  expect((await remove(id, '')).status).toBe(403);
  expect((await ask(`/s/${id}.spz`)).status).toBe(200);
  const removed = await remove(id, key);
  expect([removed.status, removed.headers.get('Access-Control-Allow-Origin')]).toEqual([200, PAGE]);
  const page = await ask(`/s/${id}`);
  expect([page.status, await page.text()]).toEqual([410, expect.stringContaining('This object was deleted')]);
  expect((await ask(`/s/${id}.spz`)).status).toBe(404);
  expect((await ask(`/s/${id}.jpg`)).status).toBe(404);
  expect((await ask(`/s/${id}.spz`, { headers: { 'If-None-Match': `"${id}"` } })).status).toBe(404);
  expect(await (await ask(`/api/objects/${id}`)).json()).toEqual({ state: 'deleted' });
  expect(kv.stored()).toBe(0);
  const writes = kv.used.writes;
  expect((await remove(id, key)).status).toBe(200);
  expect(kv.used.writes).toBe(writes);
});

it('still deletes when the writes of the day are used up', async () => {
  const { id, key } = await upload();
  now += 2000;
  kv.limits.writes = kv.used.writes;
  expect((await remove(id, key)).status).toBe(200);
  expect((await ask(`/s/${id}.spz`)).status).toBe(404);
});

it('lets the holder of the admin secret delete and see reports', async () => {
  const { id } = await upload();
  now += 2000;
  const form = await ask(`/s/${id}/report`);
  expect(await form.text()).toContain('method="post"');
  expect(await (await ask(`/s/${id}/report`, { method: 'POST' })).text()).toContain('Thank you');
  now += 2000;
  await ask(`/s/${id}/report`, { method: 'POST' });
  expect(kv.used.writes).toBe(3);
  expect((await ask('/api/reports')).status).toBe(403);
  expect((await ask('/api/reports', { headers: { Authorization: 'Bearer ' } })).status).toBe(403);
  expect(await (await ask('/api/reports', { headers: { Authorization: `Bearer ${ADMIN.replaceAll(' ', '_')}` } }, { ...env, ADMIN_SECRET: ADMIN.replaceAll(' ', '_') })).json()).toEqual({ reported: [id] });
  expect((await remove(id, 'wrong')).status).toBe(403);
  const strict = { ...env, ADMIN_SECRET: 'f'.repeat(40) };
  expect((await remove(id, 'f'.repeat(40), strict)).status).toBe(200);
});

it('does nothing with an admin secret that is missing or short', async () => {
  for (const ADMIN_SECRET of [undefined, '', 'short']) {
    const at = { ...env, ADMIN_SECRET };
    expect(await upload({ at })).toMatchObject({ status: 503, problem: 'notSetUp' });
    expect((await ask('/api/reports', { headers: { Authorization: `Bearer ${ADMIN_SECRET}` } }, at)).status).toBe(403);
  }
});

it('explains links that are expired, new, or never were', async () => {
  const { id } = await upload();
  const page = async (path: string, at = env) => {
    const response = await ask(path, {}, at);
    return [response.status, /<h1>(.*?)<\/h1>/.exec(await response.text())?.[1]];
  };
  expect(await page(`/s/${id.slice(0, -1)}${id.endsWith('0') ? '1' : '0'}`)).toEqual([404, 'Not here yet']);
  now += 3_600_000;
  expect(await page(`/s/${id.slice(0, -1)}${id.endsWith('0') ? '1' : '0'}`)).toEqual([404, 'Nothing here']);
  now += LIFETIME;
  expect(await page(`/s/${id}`)).toEqual([410, 'This link has expired']);
  expect((await ask(`/s/${id}.spz`)).status).toBe(404);
  for (const path of ['/', '/s/', '/s/abc', '/s/<script>', `/s/${id}/`, `/s/${id}.html`, `/s/${id.toUpperCase()}`]) expect(await page(path)).toEqual([404, 'Nothing here']);
  expect(kv.stored()).toBe(0);
});

it('leaves the scripts out of pages without an object', async () => {
  expect(await (await ask('/s/abc')).text()).not.toContain('<script');
});

it('is found from far away as soon as it is there, unless someone looked too early', async () => {
  const far = { ...env, SPLATS: kv.place() };
  const first = await upload();
  expect((await ask(`/s/${first.id}`, {}, far)).status).toBe(200);
  // Deleting takes up to a minute to reach a place that has just shown it.
  now += 2000;
  await remove(first.id, first.key);
  expect((await ask(`/s/${first.id}`, {}, far)).status).toBe(200);
  expect((await ask(`/s/${first.id}`)).status).toBe(410);
  now += 60_000;
  expect((await ask(`/s/${first.id}`, {}, far)).status).toBe(410);
});

it('stops an address after its share of the day, and others at the limit for all', async () => {
  for (let i = 0; i < PER_ADDRESS; i++) expect((await upload({ address: '192.0.2.1' })).status).toBe(200);
  expect(await upload({ address: '192.0.2.1' })).toMatchObject({ status: 429, problem: 'yours' });
  const { lists } = kv.used;
  expect(await upload({ address: '192.0.2.1' })).toMatchObject({ problem: 'yours' });
  expect(kv.used.lists).toBe(lists);
  for (let i = PER_ADDRESS; i < PER_DAY; i++) expect((await upload({ address: `198.51.100.${i}` })).status).toBe(200);
  expect(await upload({ address: '203.0.113.1' })).toMatchObject({ status: 429, problem: 'today' });
  now += 24 * 3_600_000;
  expect((await upload({ address: '192.0.2.1' })).status).toBe(200);
});

it('does not store or log an address', async () => {
  const logs = (['log', 'info', 'warn', 'error', 'debug'] as const).map((name) => vi.spyOn(console, name));
  await upload({ address: '198.51.100.77' });
  const everything = [...kv.entries].map(([name, { metadata }]) => name + JSON.stringify(metadata)).join();
  expect(everything).not.toContain('198.51');
  for (const log of logs) expect(log).not.toHaveBeenCalled();
  vi.restoreAllMocks();
});

it('says that the storage is full and never goes over it', async () => {
  await upload();
  const [name, entry] = [...kv.entries].find(([key]) => key.startsWith('object/'))!;
  for (let i = 0; i < 3; i++) kv.entries.set(name.slice(0, -1) + 'xyz'[i], { ...entry, metadata: { ...(entry.metadata as object), size: 300_000_000 } });
  expect(await upload()).toMatchObject({ status: 507, problem: 'full' });
});

it('answers with a clear message when each of Cloudflare’s own limits is reached', async () => {
  const { id } = await upload();
  now += 120_000;
  for (const limit of ['writes', 'lists'] as const) {
    const before = kv.limits[limit];
    kv.limits[limit] = kv.used[limit];
    const failed = await upload();
    expect(failed, limit).toMatchObject({ status: 503, problem: 'busy' });
    expect(failed.response.headers.get('Access-Control-Allow-Origin')).toBe(PAGE);
    expect((await ask(`/s/${id}`)).status).toBe(200);
    kv.limits[limit] = before;
  }
  kv.limits.reads = kv.used.reads;
  const page = await ask(`/s/${id}`);
  expect([page.status, await page.text()]).toEqual([503, expect.stringContaining('works again tomorrow')]);
  expect((await ask(`/s/${id}.spz`)).status).toBe(503);
  expect((await ask(`/api/objects/${id}`, { headers: { Origin: PAGE } })).headers.get('Access-Control-Allow-Origin')).toBe(PAGE);
});

it('holds the limits as well as it can when lists are a minute behind', async () => {
  kv.listDelay = 60_000;
  for (let i = 0; i < PER_ADDRESS + 5; i++) {
    expect((await upload()).status).toBe(200); // All within one minute, so nobody can know yet.
    now += 1000;
  }
  now += 60_000;
  expect(await upload()).toMatchObject({ problem: 'yours' });
});

it('does not send an object again that the browser still has', async () => {
  const { id } = await upload();
  const response = await ask(`/s/${id}.spz`, { headers: { 'If-None-Match': `"${id}"` } });
  expect([response.status, await response.text()]).toEqual([304, '']);
});

it('asks Turnstile only when it is set up', async () => {
  const asked = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_, init) => Response.json({ success: JSON.parse(String(init!.body)).response === 'good' }));
  expect((await upload()).status).toBe(200);
  expect(asked).not.toHaveBeenCalled();
  const at = { ...env, TURNSTILE_SECRET: 'turnstile' };
  expect(await upload({ at })).toMatchObject({ status: 403, problem: 'notAPerson' });
  expect(await upload({ at, headers: { 'X-Turnstile': 'bad' } })).toMatchObject({ problem: 'notAPerson' });
  expect((await upload({ at, headers: { 'X-Turnstile': 'good' } })).status).toBe(200);
  expect(asked.mock.calls.every(([, init]) => !String(init!.body).includes('192.0.2'))).toBe(true);
  asked.mockRejectedValue(new Error('offline'));
  expect(await upload({ at, headers: { 'X-Turnstile': 'good' } })).toMatchObject({ problem: 'notAPerson' });
  vi.restoreAllMocks();
});
