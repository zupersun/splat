// Fills cutout-files/ in the project folder, which git ignores, so the outline
// models can be used while developing. node src/cutout/browser/files.mjs <folder that holds the two .task files>
import { copyFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pack } from './pack.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const out = path.join(root, 'cutout-files');
const programs = path.join(root, 'node_modules/@mediapipe/tasks-vision/wasm');
const wanted = ['mask_tracker_wasm_module_internal.js', 'mask_tracker_wasm_module_internal.wasm', 'vision_wasm_module_internal.js', 'vision_wasm_module_internal.wasm'];
const models = ['edgetam_S512_m2_fp16.task', 'interactive_segmentation.task'];

await mkdir(out, { recursive: true });
for (const file of wanted) await copyFile(path.join(programs, file), path.join(out, file));
const given = process.argv[2] ? await readdir(process.argv[2], { recursive: true }) : [];
for (const model of models) {
  const from = given.find((file) => path.basename(file) === model);
  if (from) for (const [n, part] of pack(await readFile(path.join(process.argv[2], from)), 2).entries()) await writeFile(path.join(out, `${model}.packed${n + 1}`), part);
  else console.warn(`Not found: ${model}`);
}
console.log((await readdir(out)).join('\n'));
