// Runs the share backend on this computer, without Cloudflare: the real Worker code with
// a stand-in for KV that forgets everything when it stops.
//   npm run build:share && node share/test/serve.mjs [port] [address of the page]
// Tests can move its clock and its limits by posting {"later": <ms>, "limits": {...}} to /test.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createWorker } from '../worker/index.ts';
import { FakeKv } from './fakeKv.ts';

const [port = '5638', page = 'http://127.0.0.1:5637'] = process.argv.slice(2);
const SITE = new URL('../site/', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.md': 'text/markdown', '.wasm': 'application/wasm' };

let later = 0;
const now = () => Date.now() + later;
const kv = new FakeKv(now);
const worker = createWorker();
const env = {
  SPLATS: kv.place(),
  PAGES: page,
  ADMIN_SECRET: process.env.ADMIN_SECRET ?? 'only-for-tests-on-this-computer',
  ASSETS: { fetch: async (address) => (await asset(new URL(address).pathname)) ?? new Response(null, { status: 404 }) },
};

async function asset(pathname) {
  const file = path.join(SITE, path.normalize(decodeURIComponent(pathname)));
  if (!file.startsWith(SITE) || path.basename(file) === '_headers') return null;
  try {
    const headers = { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin' };
    if (pathname.startsWith('/assets/')) headers['Cache-Control'] = 'public, max-age=31536000, immutable';
    return new Response(await readFile(file), { headers });
  } catch {
    return null;
  }
}

async function answer(incoming) {
  const url = `http://${incoming.headers.host}${incoming.url}`;
  const hasBody = incoming.method !== 'GET' && incoming.method !== 'HEAD';
  const headers = new Headers(Object.entries(incoming.headers).filter(([, value]) => typeof value === 'string'));
  // Cloudflare sets this one itself, whatever the visitor sends.
  headers.set('CF-Connecting-IP', headers.get('x-test-address') ?? incoming.socket.remoteAddress);
  const body = hasBody ? new ReadableStream({ start: (to) => void incoming.on('data', (chunk) => to.enqueue(new Uint8Array(chunk))).on('end', () => to.close()).on('error', (error) => to.error(error)) }) : undefined;
  const request = new Request(url, { method: incoming.method, headers, body, duplex: 'half' });
  if (incoming.url === '/test') {
    const change = await request.json();
    later += change.later ?? 0;
    Object.assign(kv.limits, change.limits);
    return Response.json({ used: kv.used, stored: kv.stored(), names: [...kv.entries.keys()] });
  }
  return (await asset(new URL(url).pathname)) ?? worker.fetch(request, env, undefined, now());
}

http
  .createServer(async (incoming, outgoing) => {
    try {
      const response = await answer(incoming);
      outgoing.writeHead(response.status, Object.fromEntries(response.headers));
      if (response.body) for await (const chunk of response.body) outgoing.write(chunk);
    } catch (error) {
      console.error(error);
      if (!outgoing.headersSent) outgoing.writeHead(500);
    }
    outgoing.end();
  })
  .listen(Number(port), '127.0.0.1', () => console.log(`Sharing on http://127.0.0.1:${port} for ${page}`));
