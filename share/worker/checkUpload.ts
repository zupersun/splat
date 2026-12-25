// Decides from the bytes alone whether an upload is what this page makes: a JPEG
// and an .spz. The free plan gives 10 ms of computing per request, so the .spz is
// not unpacked in full. Only its first bytes are, and the size it says it unpacks to
// has to be exactly what its number of splats needs. A file can still lie about that
// size, which is why the page that shows it checks the whole file again
// (src/viewer/checkFile.ts).

import { MOST_SPLATS } from '../../src/viewer/checkFile.ts';

/** Finished objects had 3 to 5 MB so far. */
export const LARGEST_OBJECT = 8_000_000;
export const LARGEST_POSTER = 600_000;
const SMALLEST_POSTER_WIDTH = 900;
const LARGEST_POSTER_SIDE = 4096;

const MAGIC = 0x5053474e;
const HEADER = 16;
/** Enough packed bytes to unpack the header from. */
const START = 4096;
/** Bytes per splat by version, without its colours for other angles. */
const PER_SPLAT: Record<number, number> = { 1: 16, 2: 19, 3: 20 };
/** Numbers per colour for other angles, by degree. */
const ANGLE_COLOURS = [0, 3, 8, 15];

export async function isObject(bytes: Uint8Array<ArrayBuffer>): Promise<boolean> {
  if (bytes.length < 30 || bytes.length > LARGEST_OBJECT || bytes[0] !== 0x1f || bytes[1] !== 0x8b) return false;
  const start = await unpackStart(bytes.slice(0, START), HEADER);
  if (!start) return false;
  const header = new DataView(start.buffer, start.byteOffset);
  const perSplat = PER_SPLAT[header.getUint32(4, true)];
  const count = header.getUint32(8, true);
  const angleColours = ANGLE_COLOURS[start[12]];
  if (header.getUint32(0, true) !== MAGIC || !perSplat || angleColours === undefined) return false;
  if (count === 0 || count > MOST_SPLATS) return false;
  const unpackedSize = new DataView(bytes.buffer, bytes.byteOffset + bytes.length - 4).getUint32(0, true);
  return unpackedSize === HEADER + count * (perSplat + angleColours * 3);
}

/** The first bytes inside a gzip file, of which `packed` may be only the start. */
async function unpackStart(packed: Uint8Array<ArrayBuffer>, wanted: number): Promise<Uint8Array | null> {
  const unpacking = new DecompressionStream('gzip');
  const writer = unpacking.writable.getWriter();
  // Never closed: the end of the file is missing, and that would be an error.
  writer.write(packed).catch(() => {});
  const reader = unpacking.readable.getReader();
  const start = new Uint8Array(wanted);
  try {
    for (let got = 0; got < wanted; ) {
      const { done, value } = await Promise.race([reader.read(), tooLittle()]);
      if (done) return null;
      start.set(value.subarray(0, wanted - got), got);
      got += value.length;
    }
    return start;
  } catch {
    return null;
  } finally {
    void reader.cancel().catch(() => {});
    void writer.abort().catch(() => {});
  }
}

/** A start that holds too little would otherwise be waited on forever. */
const tooLittle = () => new Promise<never>((_, fail) => setTimeout(() => fail(new Error('Too little')), 1000));

/** Whether it is a JPEG of a sensible size. Reads the headers and not the picture. */
export function isPoster(bytes: Uint8Array): boolean {
  if (bytes.length < 100 || bytes.length > LARGEST_POSTER) return false;
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes.at(-2) !== 0xff || bytes.at(-1) !== 0xd9) return false;
  for (let at = 2; at + 9 < bytes.length; ) {
    if (bytes[at] !== 0xff) return false;
    const kind = bytes[at + 1];
    // The frame header, in any of its kinds. C4, C8 and CC are something else.
    if (kind >= 0xc0 && kind <= 0xcf && kind !== 0xc4 && kind !== 0xc8 && kind !== 0xcc) {
      const height = (bytes[at + 5] << 8) | bytes[at + 6];
      const width = (bytes[at + 7] << 8) | bytes[at + 8];
      return width >= SMALLEST_POSTER_WIDTH && width <= LARGEST_POSTER_SIDE && height > 0 && height <= LARGEST_POSTER_SIDE;
    }
    // The picture itself starts here, and had no frame header.
    if (kind === 0xda) return false;
    at += 2 + ((bytes[at + 2] << 8) | bytes[at + 3]);
  }
  return false;
}
