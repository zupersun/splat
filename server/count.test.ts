import { expect, it, vi } from 'vitest';
import site from './count';

const ask = async (path: string, { method = 'POST', from = 'https://example.com' as string | null, run = async (): Promise<unknown> => ({}) } = {}) => {
  const bind = vi.fn((..._: string[]) => ({ run }));
  const file = vi.fn(async () => new Response('a file'));
  const headers = from ? { Origin: from } : undefined;
  const { status } = await site.fetch(new Request(`https://example.com${path}`, { method, headers }), { ASSETS: { fetch: file }, TOTALS: { prepare: () => ({ bind }) } });
  return { status, added: bind.mock.calls, files: file.mock.calls.length };
};

it('adds one for today, and stores nothing else', async () => {
  const today = new Date().toISOString().slice(0, 10);
  expect(await ask('/splat/count/objects')).toEqual({ status: 204, added: [['objects', today]], files: 0 });
  expect((await ask('/splat/count/scans')).added).toEqual([['scans', today]]);
});

it('gives no total out, and takes none from other websites', async () => {
  expect(await ask('/splat/count/objects', { method: 'GET' })).toMatchObject({ status: 405, added: [] });
  expect(await ask('/splat/count/objects', { from: 'https://elsewhere.com' })).toMatchObject({ status: 403, added: [] });
  expect(await ask('/splat/count/objects', { from: null })).toMatchObject({ status: 403, added: [] });
});

it('leaves everything else to the files of the site', async () => {
  for (const path of ['/splat/about', '/splat/count/', '/splat/count/people', '/splat/count/objects/1']) expect(await ask(path, { method: 'GET' })).toEqual({ status: 200, added: [], files: 1 });
});

it('says so when the database takes no more', async () => {
  expect((await ask('/splat/count/objects', { run: async () => { throw new Error('limit'); } })).status).toBe(503);
});
