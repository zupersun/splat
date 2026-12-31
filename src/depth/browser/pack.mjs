// Turns the published weights of Depth Anything 3 Small into the files that a phone fetches:
//   node src/depth/browser/pack.mjs <model.safetensors> cutout-files
// Large tables get 8 bits a number and a factor for every row. Left out is what only serves other uses: telling the model
// known cameras, and its second answer. src/depth/files.ts opens the result.

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pack } from '../../cutout/browser/pack.mjs';

const NAME = 'depth_anything_3_small_m8.bin';
const PARTS = 2;
const UNUSED = /cam_enc|mask_token|register|_aux|head\.scratch\.refinenet4\.resConfUnit1/;
/** Added to other numbers and not multiplied with them, so every bit shows. */
const EXACT = /pos_embed|token/;
/** Smaller tables are not worth the trouble. */
const LARGE = 4000;
const MOST = 127;

const [from, to] = process.argv.slice(2);
const file = readFileSync(from);
const listed = Number(file.readBigUInt64LE(0));
const tables = JSON.parse(file.subarray(8, 8 + listed));
const index = {};
const parts = [];
let at = 0;
/** Everything begins at a multiple of four, as arrays in the browser have to. */
const put = (numbers) => {
  const bytes = Buffer.from(numbers.buffer);
  const start = at;
  const gap = Buffer.alloc((4 - (bytes.length % 4)) % 4);
  parts.push(bytes, gap);
  at += bytes.length + gap.length;
  return start;
};
for (const [name, { shape, data_offsets: range }] of Object.entries(tables)) {
  if (!name.startsWith('model.') || UNUSED.test(name)) continue;
  const [start, end] = range.map((offset) => file.byteOffset + 8 + listed + offset);
  const numbers = new Float32Array(file.buffer.slice(start, end));
  const short = name.slice('model.'.length);
  if (shape.length < 2 || numbers.length < LARGE || EXACT.test(name)) {
    index[short] = { shape, at: put(numbers) };
    continue;
  }
  const [rows] = shape;
  const along = numbers.length / rows;
  const factors = new Float32Array(rows);
  const whole = new Int8Array(numbers.length);
  for (let row = 0; row < rows; row++) {
    const own = numbers.subarray(row * along, (row + 1) * along);
    factors[row] = own.reduce((most, v) => Math.max(most, Math.abs(v)), 0) / MOST || 1;
    own.forEach((v, i) => { whole[row * along + i] = Math.round(v / factors[row]); });
  }
  index[short] = { shape, scale: put(factors), at: put(whole) };
}
const list = Buffer.from(JSON.stringify(index));
const head = Buffer.alloc(4);
head.writeUInt32LE(list.length);
const all = Buffer.concat([head, list, ...parts]);
pack(all, PARTS).forEach((part, i) => writeFileSync(join(to, `${NAME}.packed${i + 1}`), part));
console.log(`${NAME}: ${all.length} bytes`);
