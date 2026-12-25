import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const SHARE = 'https://share.test';
const object = new Uint8Array([1, 2, 3]).buffer;
const other = new Uint8Array([4, 5, 6]).buffer;
const poster = new Blob(['picture']);
const DAY = 86_400_000;

type Answer = { status?: number; body?: unknown } | 'no connection';
let answers: Answer[];
let sent: { address: string; headers: Record<string, string>; size: number }[];
let links: typeof import('./links');

class FakeRequest {
  status = 0;
  response: unknown = null;
  upload: { onprogress?: (event: object) => void } = {};
  onload?: () => void;
  onerror?: () => void;
  onabort?: () => void;
  onloadend?: () => void;
  private address = '';
  private headers: Record<string, string> = {};
  open(_: string, address: string) {
    this.address = address;
  }
  setRequestHeader(name: string, value: string) {
    this.headers[name] = value;
  }
  abort() {
    this.onabort?.();
    this.onloadend?.();
  }
  send(body: Blob) {
    sent.push({ address: this.address, headers: this.headers, size: body.size });
    const answer = answers.shift();
    if (!answer) return; // Never answers.
    queueMicrotask(() => {
      this.upload.onprogress?.({ loaded: 5, total: 10 });
      if (answer === 'no connection') this.onerror?.();
      else {
        this.status = answer.status ?? 200;
        this.response = answer.body;
        this.onload?.();
      }
      this.onloadend?.();
    });
  }
}

const good = (id = 'a') => ({ body: { id, url: `${SHARE}/s/${id}`, until: Date.now() + 7 * DAY } });
const send = (what = object, onProgress = () => {}, signal = new AbortController().signal) => links.upload({ object: what, poster, fit: 1, start: [1, 2.00049, 3], onProgress, signal });

beforeEach(async () => {
  answers = [];
  sent = [];
  const kept = new Map<string, string>();
  const storage = {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
  };
  vi.stubGlobal('localStorage', new Proxy(storage, { ownKeys: () => [...kept.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) }));
  vi.stubGlobal('XMLHttpRequest', FakeRequest);
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubEnv('VITE_SHARE_URL', `${SHARE}/`);
  vi.resetModules();
  links = await import('./links');
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

it('uploads the picture, then the object, and says how far it is', async () => {
  answers = [good()];
  const progress = vi.fn();
  const link = await send(object, progress);
  expect(link).toMatchObject({ id: 'a', url: `${SHARE}/s/a`, secret: expect.stringMatching(/^[0-9a-f]{32}$/) });
  expect(sent).toEqual([{ address: `${SHARE}/api/objects?poster=7&fit=1&view=1.000,2.000,3.000`, headers: { Authorization: `Bearer ${link.secret}`, 'Content-Type': 'application/octet-stream' }, size: 10 }]);
  expect(progress).toHaveBeenCalledWith(0.5);
});

it('remembers the link of an object while it is there', async () => {
  answers = [good()];
  const link = await send();
  const asked = vi.fn(async () => Response.json({ state: 'here' }));
  vi.stubGlobal('fetch', asked);
  expect(await links.linkOf(object)).toEqual(link);
  expect(await links.linkOf(other)).toBe(null);
  asked.mockRejectedValueOnce(new TypeError('offline'));
  expect(await links.linkOf(object)).toEqual(link);
  asked.mockResolvedValueOnce(Response.json({ state: 'deleted' }));
  expect(await links.linkOf(object)).toBe(null);
  expect(await links.linkOf(object)).toBe(null);
});

it('forgets a link that has expired, and shares again with a new secret', async () => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 25), toFake: ['Date'] });
  answers = [good('a'), good('b')];
  const first = await send();
  vi.setSystemTime(Date.now() + 8 * DAY);
  expect(await links.linkOf(object)).toBe(null);
  expect((await send()).secret).not.toBe(first.secret);
});

it('tries again with the same secret when the answer was lost', async () => {
  answers = ['no connection', good()];
  await expect(send()).rejects.toMatchObject({ trouble: 'unreachable' });
  expect(await links.linkOf(object)).toBe(null);
  await send();
  expect(sent[0].headers.Authorization).toBe(sent[1].headers.Authorization);
});

it('says what went wrong', async () => {
  const cases: [Answer, string][] = [
    [{ status: 413, body: { problem: 'tooLarge' } }, 'tooLarge'],
    [{ status: 429, body: { problem: 'yours' } }, 'yours'],
    [{ status: 429, body: { problem: 'today' } }, 'today'],
    [{ status: 507, body: { problem: 'full' } }, 'full'],
    [{ status: 503, body: null }, 'busy'],
    [{ status: 400, body: { problem: 'broken' } }, 'failed'],
    [{ status: 200, body: { hello: 1 } }, 'failed'],
  ];
  for (const [answer, trouble] of cases) {
    answers = [answer];
    await expect(send()).rejects.toMatchObject({ trouble });
  }
  vi.stubGlobal('navigator', { onLine: false });
  answers = ['no connection'];
  await expect(send()).rejects.toMatchObject({ trouble: 'offline' });
  sent = [];
  await expect(send(new ArrayBuffer(8_000_001))).rejects.toMatchObject({ trouble: 'tooLarge' });
  expect(sent).toEqual([]);
});

it('gives up when nothing moves any more, and when told to', async () => {
  vi.useFakeTimers();
  const silent = expect(send()).rejects.toMatchObject({ trouble: 'offline' });
  await vi.waitFor(() => expect(sent.length).toBe(1));
  await vi.advanceTimersByTimeAsync(31_000);
  await silent;
  const abort = new AbortController();
  const stopped = expect(send(object, () => {}, abort.signal)).rejects.toMatchObject({ name: 'AbortError' });
  await vi.waitFor(() => expect(sent.length).toBe(2));
  abort.abort();
  await stopped;
});

it('deletes with the secret, and forgets the link', async () => {
  answers = [good()];
  const link = await send();
  const asked = vi.fn(async () => new Response(null, { status: 503 }));
  vi.stubGlobal('fetch', asked);
  await expect(links.unshare(object, link)).rejects.toMatchObject({ trouble: 'busy' });
  asked.mockRejectedValueOnce(new TypeError('offline'));
  await expect(links.unshare(object, link)).rejects.toMatchObject({ trouble: 'offline' });
  asked.mockImplementation(async () => Response.json({ state: 'here' }));
  expect(await links.linkOf(object)).toEqual(link);
  await links.unshare(object, link);
  expect(asked).toHaveBeenLastCalledWith(`${SHARE}/api/objects/a`, { method: 'DELETE', headers: { Authorization: `Bearer ${link.secret}` } });
  expect(await links.linkOf(object)).toBe(null);
});

it('works without storage, except for deleting later', async () => {
  vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } });
  answers = [good()];
  expect((await send()).id).toBe('a');
  expect(await links.linkOf(object)).toBe(null);
});
