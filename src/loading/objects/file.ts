// The splats of an object as a small file: 19 bytes each, one kind of number after the other,
// because gzip then finds more to save.

import { cross, dot, plus, scale, unit, type Splat, type Vector } from '../splats.ts';

/** Places reach from -FARTHEST to FARTHEST. */
const FARTHEST = 2;
const [SMALLEST, LARGEST] = [0.004, 0.15];
const BYTES = 19;

export function pack(splats: Splat[]): Uint8Array {
  const file = new Uint8Array(splats.length * BYTES);
  splats.forEach(({ place, out, along, length, width, colour, bend, fade }, i) => {
    const [first, second] = frame(out);
    const angle = Math.atan2(dot(along, second), dot(along, first));
    const size = (value: number) => (Math.log(value / SMALLEST) / Math.log(LARGEST / SMALLEST)) * 255;
    const bytes = [
      ...place.flatMap((value) => {
        const whole = Math.round(((value / FARTHEST + 1) / 2) * 65535);
        return [whole >> 8, whole & 255];
      }),
      ...folded(out).map((value) => (value + 1) * 127.5),
      (((angle / Math.PI + 2) % 1) * 256) % 255.5,
      size(length),
      size(width),
      ...colour.map((value) => Math.min(1, value) * 255),
      // Whole numbers from 0 to 254, so that no change stays no change.
      ...[...bend, ...fade].map((value) => (Math.max(-1, Math.min(1, value)) + 1) * 127),
    ];
    bytes.forEach((byte, at) => (file[at * splats.length + i] = Math.round(byte)));
  });
  return file;
}

export function unpack(file: Uint8Array): Splat[] {
  const count = file.length / BYTES;
  return Array.from({ length: count }, (_, i) => {
    const byte = (at: number) => file[at * count + i]!;
    const place = [0, 2, 4].map((at) => (((byte(at) * 256 + byte(at + 1)) / 65535) * 2 - 1) * FARTHEST) as Vector;
    const out = unfolded(byte(6) / 127.5 - 1, byte(7) / 127.5 - 1);
    const [first, second] = frame(out);
    const angle = (byte(8) / 256) * Math.PI;
    const change = (at: number) => byte(at) / 127 - 1;
    const size = (at: number) => SMALLEST * (LARGEST / SMALLEST) ** (byte(at) / 255);
    return {
      place, out, along: plus(scale(first, Math.cos(angle)), scale(second, Math.sin(angle))),
      length: size(9), width: size(10), colour: [byte(11) / 255, byte(12) / 255, byte(13) / 255],
      bend: [change(14), change(15), change(16)], fade: [change(17), change(18)],
    };
  });
}

/** Two directions across this one. They are the same for the direction before and after it was packed, so nearly. */
function frame(out: Vector): [Vector, Vector] {
  const packed = unfolded(...(folded(out).map((value) => Math.round((value + 1) * 127.5) / 127.5 - 1) as [number, number]));
  const first = unit(cross(packed, Math.abs(packed[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
  return [first, cross(packed, first)];
}

/** A direction as two numbers from -1 to 1: the ball unfolded into a square. */
function folded(out: Vector): [number, number] {
  const [x, y, z] = scale(out, 1 / (Math.abs(out[0]) + Math.abs(out[1]) + Math.abs(out[2])));
  return z >= 0 ? [x, y] : [(1 - Math.abs(y)) * (x < 0 ? -1 : 1), (1 - Math.abs(x)) * (y < 0 ? -1 : 1)];
}

function unfolded(x: number, y: number): Vector {
  const z = 1 - Math.abs(x) - Math.abs(y);
  return unit(z >= 0 ? [x, y, z] : [(1 - Math.abs(y)) * (x < 0 ? -1 : 1), (1 - Math.abs(x)) * (y < 0 ? -1 : 1), z]);
}
