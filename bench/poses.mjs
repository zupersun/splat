// How far a solver's cameras are from the truth.
// node bench/poses.mjs --set cube-turned --cams solve.json [--quiet]
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { align, middle, readCameras } from './align.mjs';
import { SETS, readArguments } from './lib.mjs';

const { options } = readArguments(['quiet', 'json']);
const truth = JSON.parse(await readFile(path.join(SETS, options.set, 'truth.json')));
const { move, cameras, missing } = align(readCameras(JSON.parse(await readFile(options.cams))), truth.frames);
const summary = {
  set: options.set, placed: cameras.length, missing, agreeing: cameras.filter((c) => c.agrees).length,
  median_degrees: middle(cameras.map((c) => c.degrees)), worst_degrees: Math.max(...cameras.map((c) => c.degrees)),
  median_position: middle(cameras.map((c) => c.position)), worst_position: Math.max(...cameras.map((c) => c.position)),
  scale: move.scale,
};
if (options.json) console.log(JSON.stringify({ ...summary, cameras, move }));
else {
  if (!options.quiet) for (const c of cameras) console.log(`${String(c.index).padStart(4)}  position ${String(c.seg).padStart(2)}  ${c.degrees.toFixed(2).padStart(7)} deg  ${(c.position * 100).toFixed(2).padStart(7)} % of distance${c.agrees ? '' : '   <- off'}`);
  console.log(`${summary.set}: ${summary.placed} placed, ${missing} missing, ${summary.agreeing} agree. Rotation: median ${summary.median_degrees.toFixed(2)}, worst ${summary.worst_degrees.toFixed(2)} deg. Position: median ${(summary.median_position * 100).toFixed(2)}, worst ${(summary.worst_position * 100).toFixed(2)} % of the distance.`);
}
