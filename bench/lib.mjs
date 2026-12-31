// Shared by the commands: a small file server and Chrome.
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const BENCH = path.dirname(fileURLToPath(import.meta.url));
export const OUT = path.join(BENCH, 'out');
export const SETS = path.join(OUT, 'sets');
const ROOT = path.dirname(BENCH);
const PORT = 5800;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.wasm': 'application/wasm' };

/** Where playwright-core is installed. It is not one of this project's packages. */
const PLAYWRIGHT = process.env.BENCH_PLAYWRIGHT;
if (!PLAYWRIGHT) throw new Error('Set BENCH_PLAYWRIGHT to a folder in which playwright-core is installed, ending in a slash.');

/** Serves the project folder to this computer only. Two commands may run at once, so a busy port is not an error. */
async function serve() {
  const server = createServer((request, response) => {
    const file = path.normalize(path.join(ROOT, decodeURIComponent(new URL(request.url, 'http://x').pathname)));
    const allowed = [BENCH, path.join(ROOT, 'node_modules')].some((folder) => file.startsWith(folder + path.sep));
    if (!allowed || !existsSync(file) || !statSync(file).isFile()) return response.writeHead(404).end();
    response.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
    createReadStream(file).pipe(response);
  });
  const listen = (port) => new Promise((resolve, reject) => server.once('error', reject).listen(port, '127.0.0.1', resolve));
  await listen(PORT).catch((error) => { if (error.code !== 'EADDRINUSE') throw error; return listen(0); });
  return { server, origin: `http://127.0.0.1:${server.address().port}` };
}

/** Runs `work(openPage)` with Chrome, and always cleans up. `from` when another server has the pages. */
export async function withChrome(work, from) {
  const { chromium } = createRequire(PLAYWRIGHT)('playwright-core');
  const { server, origin } = from ? { origin: from } : await serve();
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-unsafe-webgpu'] });
  try {
    return await work(async (page, ready) => {
      const tab = await browser.newPage();
      tab.on('pageerror', (error) => console.error('page:', error.message));
      tab.on('console', (message) => ['error', 'warning'].includes(message.type()) && process.env.BENCH_DEBUG && console.error('page:', message.text()));
      await tab.goto(`${origin}/bench/page/${page}`);
      await tab.waitForFunction((name) => window[name], ready, { timeout: 20_000 });
      return tab;
    });
  } finally {
    await browser.close();
    server?.close();
  }
}

/** Splits `--name value` and `--flag` from the rest. */
export function readArguments(flags = []) {
  const options = {}, rest = [];
  const given = process.argv.slice(2);
  while (given.length) {
    const word = given.shift();
    if (!word.startsWith('--')) rest.push(word);
    else if (flags.includes(word.slice(2))) options[word.slice(2)] = true;
    else options[word.slice(2)] = given.shift();
  }
  return { options, rest };
}
