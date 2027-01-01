import { afterEach, expect, it, vi } from 'vitest';
import { tally } from './tally';

afterEach(() => vi.unstubAllGlobals());

it('sends only which total goes up, and only from the published site', () => {
  const fetch = vi.fn(async (..._: unknown[]) => new Response());
  vi.stubGlobal('fetch', fetch);
  tally('objects');
  expect(fetch).not.toHaveBeenCalled();
  tally('objects', true);
  expect(fetch.mock.calls).toEqual([['/count/objects', { method: 'POST', keepalive: true, credentials: 'omit' }]]);
});

it('does not mind when there is no connection', async () => {
  vi.stubGlobal('fetch', async () => { throw new TypeError('offline'); });
  tally('scans', true);
  await new Promise((done) => setTimeout(done));
});
