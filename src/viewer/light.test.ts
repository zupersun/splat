import { expect, it } from 'vitest';
import { writeSpz } from '../shape/spz';
import { glossIn, lit } from './light';
import spark from '../../node_modules/@sparkjsdev/spark/dist/spark.module.js?raw';

const one = { count: 1, centre: new Float32Array(3), size: new Float32Array(3).fill(0.1), turn: Float32Array.from([0, 0, 0, 1]), colour: new Float32Array(3), opacity: Float32Array.from([1]) };

it('reads from our own files how shiny the object is', async () => {
  for (const gloss of [0, 0.4, 1]) expect(await glossIn(await writeSpz(one, gloss))).toBeCloseTo(gloss, 2);
});

it('leaves all other files as they are', async () => {
  expect(await glossIn(await writeSpz(one))).toBeNull();
  expect(await glossIn(new TextEncoder().encode('ply').buffer as ArrayBuffer)).toBeNull();
  expect(await glossIn(Uint8Array.from([0x1f, 0x8b, 1, 2, 3]).buffer)).toBeNull();
  expect(await glossIn(new ArrayBuffer(0))).toBeNull();
});

it('finds its places in the shader of the Spark that is installed', () => {
  const shader = spark.slice(spark.lastIndexOf('void main() {', spark.indexOf('vRgba = rgba;')) - 4000, spark.indexOf('vRgba = rgba;') + 200);
  const changed = lit(shader);
  expect(changed).toContain('litColour(rgba.rgb');
  expect(lit('void main() {}')).toBeNull();
});
