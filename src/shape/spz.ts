// Writes splats as an .spz file, version 2, which every viewer reads.
// The layout is Niantic's: https://github.com/nianticlabs/spz

export interface Splats {
  count: number;
  centre: Float32Array;
  /** Along the splat's own x, y and z. */
  size: Float32Array;
  /** x, y, z, w. */
  turn: Float32Array;
  colour: Float32Array;
  opacity: Float32Array;
}

const MAGIC = 0x5053474e;
/** Positions are stored in steps of 1/16384, which leaves room up to 512. */
const FRACTION_BITS = 14;
const COLOUR_SCALE = 0.15;
/** Turns a colour into the first number of its spherical harmonics. */
const SH = 0.28209479177387814;

const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v)));

export function spzBytes({ count, centre, size, turn, colour, opacity }: Splats): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(16 + count * 19);
  const header = new DataView(bytes.buffer);
  header.setUint32(0, MAGIC, true);
  header.setUint32(4, 2, true);
  header.setUint32(8, count, true);
  bytes[13] = FRACTION_BITS;
  let to = 16;
  for (let i = 0; i < count * 3; i++, to += 3) {
    const v = Math.round(centre[i] * 2 ** FRACTION_BITS);
    bytes[to] = v & 255;
    bytes[to + 1] = (v >> 8) & 255;
    bytes[to + 2] = (v >> 16) & 255;
  }
  for (let i = 0; i < count; i++) bytes[to++] = byte(opacity[i] * 255);
  for (let i = 0; i < count * 3; i++) bytes[to++] = byte((((colour[i] - 0.5) / SH) * COLOUR_SCALE + 0.5) * 255);
  for (let i = 0; i < count * 3; i++) bytes[to++] = byte((Math.log(size[i]) + 10) * 16);
  for (let i = 0; i < count; i++) {
    const sign = turn[i * 4 + 3] < 0 ? -1 : 1;
    for (let k = 0; k < 3; k++) bytes[to++] = byte(turn[i * 4 + k] * sign * 127.5 + 127.5);
  }
  return bytes;
}

export async function writeSpz(splats: Splats): Promise<ArrayBuffer> {
  const packed = new Blob([spzBytes(splats)]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Response(packed).arrayBuffer();
}
