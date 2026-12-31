// Builds the object of a computer-made scan with the code in src/shape as it is now, and scores it.
// node bench/build.mjs cube-turned [--name mine] [--log]
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createServer } from 'vite';
import { BENCH, OUT, readArguments, SETS, withChrome } from './lib.mjs';
import { describe, scoreSplat } from './scoring.mjs';

const { options, rest: [set] } = readArguments(['log']);
if (!set) throw new Error('Usage: node bench/build.mjs <set> [--name <name of the result>] [--log]');
const { frames } = JSON.parse(await readFile(path.join(SETS, set, 'truth.json')).catch(() => { throw new Error(`Make it first: node bench/gen.mjs ${set}`); }));
const out = path.join(OUT, 'built', options.name ?? set);

// The site's own settings, because they change Splat.js. A saved file must not load the page again.
const vite = await createServer({ root: path.dirname(BENCH), logLevel: 'error', server: { host: '127.0.0.1', port: 5810, watch: null, hmr: false } });
await vite.listen();
try {
  const { bytes, cams, transform, positions, seconds, log } = await withChrome(async (openPage) => {
    const page = await openPage('build.html', 'build');
    return page.evaluate(([folder, frames]) => window.build(folder, frames), [`/bench/out/sets/${set}`, frames]);
  }, vite.resolvedUrls.local[0].replace(/\/$/, ''));
  const spz = Buffer.from(bytes, 'base64');
  await mkdir(path.dirname(out), { recursive: true });
  await writeFile(`${out}.spz`, spz);
  await writeFile(`${out}.cams.json`, JSON.stringify({ cams, transform }));
  await writeFile(`${out}.log`, log.join('\n'));
  if (options.log) console.log(log.join('\n'));
  console.log(`${set}: ${cams.length} of ${frames.length} pictures used, in ${seconds.toFixed(1)} s. Positions: ${positions.map((group) => `${group[0]} to ${group.at(-1)} (${group.length})`).join(', ')}`);
  const report = await withChrome((openPage) => scoreSplat(openPage, { set, spz, cams: { cams, transform }, out }));
  console.log(`${describe(report)}\n${out}.spz, .cams.json, .log, .json and .png`);
} finally {
  await vite.close();
}
