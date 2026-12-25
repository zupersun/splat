import { gzipSync } from 'fflate';
import { spzBytes } from '../../src/shape/spz.ts';

export const own = (bytes: Uint8Array) => new Uint8Array(bytes) as Uint8Array<ArrayBuffer>;

export function spz(count = 500): Uint8Array<ArrayBuffer> {
  const unpacked = spzBytes({
    count,
    centre: Float32Array.from({ length: count * 3 }, () => Math.random()),
    size: new Float32Array(count * 3).fill(0.01),
    turn: new Float32Array(count * 4).fill(0.5),
    colour: Float32Array.from({ length: count * 3 }, () => Math.random()),
    opacity: new Float32Array(count).fill(1),
  });
  return own(gzipSync(unpacked));
}

/** Not a picture that opens, but with the headers of one. */
export function jpeg(width = 1200, height = 1200, length = 2000): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(length);
  bytes.set([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 17, 8, height >> 8, height & 255, width >> 8, width & 255, 3]);
  bytes.set([0xff, 0xd9], length - 2);
  return bytes;
}
