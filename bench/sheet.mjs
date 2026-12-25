// One picture showing a whole set, to look it over. node bench/sheet.mjs <set> [--every 5] [--width 216] [--out file.png]
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { OUT, SETS, readArguments, withChrome } from './lib.mjs';

const { options, rest: [name] } = readArguments();
const truth = JSON.parse(await readFile(path.join(SETS, name, 'truth.json')));
const url = (file) => `/bench/out/sets/${name}/${file}`;
const chunk = (list, n) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));
const shown = chunk(truth.frames.filter((_, i) => i % Number(options.every ?? 1) === 0), 12);
const rows = [...shown.flatMap((row) => [row.map((f) => url(f.file)), row.map((f) => url(f.mask))]), ...chunk(truth.holdouts.map((h) => url(h.file)), 12)];
const file = options.out ?? path.join(OUT, `${name}.png`);
await withChrome(async (openPage) => {
  const page = await openPage('sheet.html', 'sheet');
  await writeFile(file, Buffer.from(await page.evaluate(([r, w]) => sheet(r, w), [rows, Number(options.width ?? 170)]), 'base64'));
});
console.log(file);
