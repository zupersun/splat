// Runs the built module in Chrome. Needs cutout-files/ (see files.mjs), system
// Chrome and playwright-core, found the same way as for bench/.
//
//   node src/cutout/browser/check.mjs outlines cube-turned mug-turned   overlap with the exact outlines of bench scans
//   node src/cutout/browser/check.mjs fallback cube-turned              the same with the segmenter, which browsers without JSPI get
//   node src/cutout/browser/check.mjs privacy cube-turned               proves that nothing leaves this computer
//   node src/cutout/browser/check.mjs stop cube-turned                  stops half-way, then starts again
import { createReadStream, existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../..');
const SETS = path.join(ROOT, 'bench/out/sets');
const PLAYWRIGHT = process.env.BENCH_PLAYWRIGHT;
if (!PLAYWRIGHT) throw new Error('Set BENCH_PLAYWRIGHT to a folder in which playwright-core is installed, ending in a slash.');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.wasm': 'application/wasm' };

/**
 * Builds the page as it would be published. `guarded: false` leaves out the network guard, to see that the check notices.
 * `tracker: false` behaves like a browser that cannot run the tracker.
 */
export async function buildPage({ guarded = true, tracker = true } = {}) {
  const outDir = mkdtempSync(path.join(tmpdir(), 'cutout-check-'));
  process.once('exit', () => rmSync(outDir, { recursive: true, force: true }));
  const changes = [];
  if (!guarded) changes.push(['cutout.worker.ts', /^stayHome\(self.*$/m, '']);
  if (!tracker) changes.push(['tracker.ts', /["']Suspending["'] in WebAssembly/, 'false']);
  const made = new Set();
  const change = {
    name: 'changed-code',
    transform(code, id) {
      for (const [file, from, to] of changes) {
        if (!id.endsWith(`/${file}`) || !from.test(code)) continue;
        made.add(file);
        code = code.replace(from, to);
      }
      return code;
    },
  };
  await build({ root: HERE, configFile: false, logLevel: 'error', plugins: [change], worker: { format: 'es', plugins: () => [change] }, build: { outDir, emptyOutDir: true } });
  if (made.size < changes.length) throw new Error('The code no longer has the lines that this check changes');
  return outDir;
}

/** Serves the page, the models and the scans to this computer only. `folders` maps more addresses to folders. */
export async function serve(page, folders = {}, port = 0) {
  const mounts = { '/cutout-files/': path.join(ROOT, 'cutout-files'), '/sets/': SETS, ...folders, '/': page };
  const server = createServer((request, response) => {
    const { pathname } = new URL(request.url, 'http://x');
    const mount = Object.keys(mounts).find((prefix) => pathname.startsWith(prefix));
    const file = path.join(mounts[mount], path.normalize(`/${decodeURIComponent(pathname.slice(mount.length)) || 'index.html'}`));
    if (!file.startsWith(mounts[mount]) || !existsSync(file) || !statSync(file).isFile()) return response.writeHead(404).end();
    response.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'content-length': statSync(file).size, 'cache-control': 'no-store' });
    createReadStream(file).pipe(response);
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(port, '127.0.0.1', resolve));
  return { origin: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}

/** Chrome that cannot look up any name, so even a leak found by this check goes nowhere. */
export async function openChrome(origin, args = []) {
  const { chromium } = createRequire(PLAYWRIGHT)('playwright-core');
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--use-angle=metal', '--enable-unsafe-webgpu', '--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1', ...args],
  });
  const page = await (await browser.newContext()).newPage();
  page.on('pageerror', (error) => console.error('page:', error.message));
  page.on('console', (message) => process.env.BENCH_DEBUG && console.error('page:', message.text().slice(0, 300)));
  await page.goto(origin);
  await page.waitForFunction('window.run');
  return { browser, page };
}

/** The pictures of a bench scan, their outlines, and a tap in the middle of the object in the first picture without a hand. */
export function scan(name) {
  const { frames, width, height } = JSON.parse(readFileSync(path.join(SETS, name, 'truth.json'), 'utf8'));
  const picture = frames.findIndex((frame) => !frame.hand);
  const { t, f } = frames[picture];
  return {
    pictures: frames.map((frame) => `/sets/${name}/${frame.file}`),
    masks: frames.map((frame) => `/sets/${name}/${frame.mask}`),
    hands: frames.map((frame) => frame.hand),
    tap: { picture, x: 0.5 + (f * t[0]) / t[2] / width, y: 0.5 + (f * t[1]) / t[2] / height },
  };
}

const average = (list, key) => (list.reduce((sum, item) => sum + item[key], 0) / list.length).toFixed(3);

async function outlines(names, tracker = true) {
  const site = await serve(await buildPage({ tracker }));
  const { browser, page } = await openChrome(site.origin);
  try {
    for (const name of names) {
      const { pictures, masks, tap } = scan(name);
      const { ms, results } = await page.evaluate(async ([pictures, masks, tap]) => {
        const { cut, ms } = await run(pictures, tap);
        return { ms, results: cut ? await compare(cut, masks) : [] };
      }, [pictures, masks, tap]);
      if (!results.length) { console.log(`${name}: nothing found at the tap`); process.exitCode = 1; continue; }
      const worst = results.toSorted((a, b) => a.overlap - b.overlap).slice(0, 4);
      console.log(`${name}: overlap ${average(results, 'overlap')}, missing ${average(results, 'missing')}, extra ${average(results, 'extra')}, ${(ms / 1000).toFixed(1)} s`);
      console.log(`  worst: ${worst.map((r) => `${r.picture} ${r.overlap.toFixed(2)} (missing ${r.missing.toFixed(2)}, extra ${r.extra.toFixed(2)})`).join(', ')}`);
    }
  } finally {
    await browser.close();
    site.close();
  }
}

/** Every request Chrome started while `use` ran, from its own network log, workers and all. */
async function requests(options, use) {
  const site = await serve(await buildPage(options));
  const folder = mkdtempSync(path.join(tmpdir(), 'cutout-net-'));
  const log = path.join(folder, 'net.json');
  const { browser, page } = await openChrome(site.origin, [`--log-net-log=${log}`]);
  const from = Date.now();
  await use(page);
  const seconds = (Date.now() - from) / 1000;
  await browser.close();
  site.close();
  const { events } = JSON.parse(readFileSync(log, 'utf8'));
  rmSync(folder, { recursive: true });
  const urls = [...new Set(events.map(({ params }) => params?.url).filter((url) => /^(https?|wss?):/.test(url)))];
  return { seconds, own: urls.filter((url) => url.startsWith(`${site.origin}/`)), other: urls.filter((url) => !url.startsWith(`${site.origin}/`)) };
}

/**
 * The library reports once a minute. Filming takes longer than that, and the model is open all the while.
 * So the tracker stays open for 75 seconds, and the slower segmenter gets every picture twice. Without the guard the check has to see the
 * report, or it proves nothing. What Chrome asks for by itself also happens on a page that does nothing.
 */
async function privacy([name]) {
  const { pictures, tap } = scan(name);
  const idle = await requests({}, (page) => page.waitForTimeout(5000));
  console.log(`Page that does nothing: ${idle.other.join(', ') || 'no requests to others'}`);
  for (const tracker of [true, false]) {
    const cut = (page) => page.evaluate(([pictures, tap, openFor]) => run(pictures, tap, undefined, openFor).then(() => {}), [tracker ? pictures : [...pictures, ...pictures], tap, tracker ? 75_000 : 0]);
    console.log(tracker ? 'Tracker' : 'Segmenter');
    const without = await requests({ tracker, guarded: false }, cut);
    const report = without.other.filter((url) => !idle.other.includes(url));
    console.log(`  guard removed:  ${report.join(', ') || 'no report seen, so this proves nothing'} (${without.seconds.toFixed(0)} s)`);
    const guarded = await requests({ tracker }, cut);
    const leaks = guarded.other.filter((url) => !idle.other.includes(url));
    console.log(`  guard in place: ${guarded.own.length} addresses on our own site, others: ${leaks.join(', ') || 'none'} (${guarded.seconds.toFixed(0)} s)`);
    if (!report.length || leaks.length) process.exitCode = 1;
  }
}

async function stop([name]) {
  const site = await serve(await buildPage());
  const { browser, page } = await openChrome(site.origin);
  const { pictures, tap } = scan(name);
  const message = await page.evaluate(([pictures, tap]) => run(pictures, tap, 10).then(() => 'was not stopped', (error) => error.message), [pictures, tap]);
  const again = await page.evaluate(([pictures, tap]) => run(pictures, tap).then(({ cut }) => cut.outlines.filter((o) => o.mask).length), [pictures, tap]);
  console.log(`Stopped after 10 outlines: ${message}. Second run: ${again} of ${pictures.length} outlines.`);
  await browser.close();
  site.close();
  if (message !== 'Stopped by the check' || !again) process.exitCode = 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [what, ...names] = process.argv.slice(2);
  await { outlines, fallback: (names) => outlines(names, false), privacy, stop }[what](names);
}
