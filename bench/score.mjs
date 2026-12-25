// Scores a finished splat against the truth.
// node bench/score.mjs --set cube-turned --spz result.spz --cams solve.json [--out bench/out/scores/name]
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { OUT, readArguments, withChrome } from './lib.mjs';
import { describe, scoreSplat } from './scoring.mjs';

const { options } = readArguments();
if (!options.set || !options.spz || !options.cams) throw new Error('Usage: node bench/score.mjs --set <set> --spz <file> --cams <json> [--out <path without ending>]');
const out = options.out ?? path.join(OUT, 'scores', `${options.set}-${path.basename(options.spz, '.spz')}`);
const spz = await readFile(options.spz), cams = JSON.parse(await readFile(options.cams));
const report = await withChrome((openPage) => scoreSplat(openPage, { set: options.set, spz, cams, out }));
console.log(`${options.set}: ${report.splats} splats\n${describe(report)}\n${out}.png and .json`);
