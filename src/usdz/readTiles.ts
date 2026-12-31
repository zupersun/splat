// Reads the painted surface back out of a finished object's file. Every point
// of it is one tile there, see shape/tiles.ts. The layer under the tiles says
// nothing new, and is left out.

/** Points on a surface, in the units of the file, with y up. */
export interface Skin {
  count: number;
  at: Float32Array;
  facing: Float32Array;
  /** From 0 to 1. */
  colour: Float32Array;
  /** How far apart the points are around each of them: closer where there is print or an edge. */
  apart: Float32Array;
  /** The mean of that over the surface. */
  step: number;
}

const MAGIC = 0x5053474e;
const COLOUR_SCALE = 0.15;
const SH = 0.28209479177387814;
/** Tiles are a little less than solid, those that lie face down a little less again, and what lies under them is solid. See SOLID and FACE_DOWN in shape/tiles.ts. */
const TILE = 252;
const OVER = 251;
const UNDER = 255;
/** A tile's size is this fraction of the distance between points, see WIDE there. */
const WIDE = 0.5;

/** Null when the file is not one of ours: any other splats have no surface to speak of. */
export async function readSkin(file: ArrayBuffer): Promise<Skin | null> {
  const stream = new Blob([file]).stream().pipeThrough(new DecompressionStream('gzip'));
  return skinIn(new Uint8Array(await new Response(stream).arrayBuffer()));
}

export function skinIn(bytes: Uint8Array): Skin | null {
  if (bytes.length < 16) return null;
  const header = new DataView(bytes.buffer, bytes.byteOffset);
  const all = header.getUint32(8, true);
  if (header.getUint32(0, true) !== MAGIC || header.getUint32(4, true) !== 2 || bytes[12] !== 0 || bytes.length !== 16 + all * 19 || !all) return null;
  const [alphas, colours, sizes, turns] = [16 + all * 9, 16 + all * 10, 16 + all * 13, 16 + all * 16];
  const unit = 2 ** -bytes[13];
  let count = 0;
  while (count < all && (bytes[alphas + count] === TILE || bytes[alphas + count] === OVER)) count++;
  if (!count || count === all) return null;
  for (let i = count; i < all; i++) if (bytes[alphas + i] !== UNDER) return null;
  const skin: Skin = { count, at: new Float32Array(count * 3), facing: new Float32Array(count * 3), colour: new Float32Array(count * 3), apart: new Float32Array(count), step: 0 };
  let area = 0;
  let volume = 0;
  for (let i = 0; i < count; i++) {
    const size = sizes + i * 3;
    if (bytes[size] !== bytes[size + 1] || bytes[size] <= bytes[size + 2]) return null;
    const apart = (skin.apart[i] = Math.exp(bytes[size] / 16 - 10) / WIDE);
    area += apart ** 2;
    volume += apart ** 3;
    for (let k = 0; k < 3; k++) {
      const p = 16 + (i * 3 + k) * 3;
      skin.at[i * 3 + k] = ((bytes[p] | (bytes[p + 1] << 8) | (bytes[p + 2] << 16)) << 8 >> 8) * unit;
      const level = ((bytes[colours + i * 3 + k] / 255 - 0.5) / COLOUR_SCALE) * SH + 0.5;
      skin.colour[i * 3 + k] = Math.max(0, Math.min(1, level));
    }
    // The tile's z axis, once turned.
    const x = bytes[turns + i * 3] / 127.5 - 1;
    const y = bytes[turns + i * 3 + 1] / 127.5 - 1;
    const z = bytes[turns + i * 3 + 2] / 127.5 - 1;
    const w = Math.sqrt(Math.max(0, 1 - x * x - y * y - z * z));
    const fx = 2 * (x * z + w * y);
    const fy = 2 * (y * z - w * x);
    const fz = 1 - 2 * (x * x + y * y);
    const long = (Math.hypot(fx, fy, fz) || 1) * (bytes[alphas + i] === OVER ? -1 : 1);
    skin.facing[i * 3] = fx / long;
    skin.facing[i * 3 + 1] = fy / long;
    skin.facing[i * 3 + 2] = fz / long;
  }
  skin.step = volume / area;
  return skin;
}
