// Makes a model smaller for the way to the phone. Its numbers are 16 bits long,
// and their first halves are much alike while their second halves are noise. So
// in every block the first halves go together, and then gzip finds more to save.
// src/cutout/packed.ts turns it back into exactly the same file.
import { gzipSync } from 'node:zlib';

/** The same as in packed.ts. */
const BLOCK = 2 ** 20;

/** @param {Uint8Array} file @param {number} parts @returns {Uint8Array[]} Parts of the same length, because free hosting takes no file over 25 MiB. */
export function pack(file, parts) {
  const sorted = new Uint8Array(file.length);
  for (let start = 0; start < file.length; start += BLOCK) {
    const length = Math.min(BLOCK, file.length - start);
    const half = Math.ceil(length / 2);
    for (let i = 0; i < length; i++) sorted[start + (i % 2 ? half : 0) + (i >> 1)] = file[start + i];
  }
  const packed = gzipSync(sorted, { level: 9, memLevel: 9 });
  const long = Math.ceil(packed.length / parts);
  return Array.from({ length: parts }, (_, n) => packed.subarray(n * long, (n + 1) * long));
}
