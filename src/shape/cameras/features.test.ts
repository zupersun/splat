import { expect, it } from 'vitest';
import { grayIn, lookAlikes, putAway, type Features } from './features';

/** Every list says which of the 128 numbers are filled, evenly, to the length that the detector gives. */
function features(...filled: number[][]): Features {
  const look = new Uint8Array(filled.length * 128);
  filled.forEach((places, i) => places.forEach((k) => (look[i * 128 + k] = Math.round(512 / Math.sqrt(places.length)))));
  const none = new Float32Array(filled.length);
  return { n: filled.length, x: none, y: none, scale: none, angle: none, look };
}
const from = (start: number, count = 16) => Array.from({ length: count }, (_, k) => start + k);

it('pairs what looks alike', () => {
  expect(lookAlikes(features(from(0), from(40)), features(from(41), from(1)))).toEqual([{ a: 1, b: 0 }, { a: 0, b: 1 }]);
});

it('does not take the only candidate when it looks nothing alike', () => {
  expect(lookAlikes(features(from(0)), features(from(60)))).toEqual([]);
  expect(lookAlikes(features(from(0)), features(from(1)))).toHaveLength(1);
});

it('puts the brightness of a picture away and gets back the same numbers', async () => {
  const gray = Float32Array.from({ length: 5000 }, (_, i) => ((i * 7919) % 5000) / 4999);
  const away = putAway(gray);
  expect(away.size).toBe(gray.length * 2);
  expect(await grayIn({ gray: away })).toEqual(Uint16Array.from(gray, (v) => Math.round(v * 65535)));
});
