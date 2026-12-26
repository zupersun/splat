// Turns a model that browser/pack.mjs made smaller back into the same file, a
// block at a time, so that a phone never holds all of it twice.

import { DownloadProblem } from '../problems';

/** The same as in pack.mjs. */
const BLOCK = 2 ** 20;

/** `bytes` is how long the file has to be in the end. */
export function unpacked(packed: ReadableStream<Uint8Array<ArrayBuffer>>, bytes: number): ReadableStream<Uint8Array<ArrayBuffer>> {
  const reader = packed.pipeThrough(new DecompressionStream('gzip')).getReader();
  const block = new Uint8Array(BLOCK);
  let filled = 0;
  let given = 0;
  let rest = new Uint8Array(0);
  return new ReadableStream({
    async pull(to) {
      try {
        while (filled < BLOCK) {
          if (!rest.length) {
            const { done, value } = await reader.read();
            if (done) break;
            rest = value as Uint8Array<ArrayBuffer>;
            continue;
          }
          const taken = rest.subarray(0, BLOCK - filled);
          block.set(taken, filled);
          filled += taken.length;
          rest = rest.subarray(taken.length);
        }
      } catch (error) {
        throw new DownloadProblem(`A model arrived damaged: ${error}`);
      }
      if (filled) {
        const out = new Uint8Array(filled);
        const half = Math.ceil(filled / 2);
        for (let i = 0; i < filled; i++) out[i] = block[(i % 2 ? half : 0) + (i >> 1)];
        given += filled;
        filled = 0;
        return to.enqueue(out);
      }
      if (given !== bytes) throw new DownloadProblem(`A model arrived with ${given} bytes instead of ${bytes}`);
      to.close();
    },
    cancel: (reason) => reader.cancel(reason),
  });
}
