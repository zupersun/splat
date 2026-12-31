import { describe, expect, it } from 'vitest';
import spark from '../../node_modules/@sparkjsdev/spark/dist/spark.module.js?raw';
import { WORDS } from '../shape/paint/reflections';
import { lit } from './light';
import { mirroring, nearestTo, shareFrom } from './reflections';

/** Pictures taken from around the object, so many degrees along. */
const from = (...degrees: number[]) => Float32Array.from(degrees.flatMap((d) => [3 * Math.cos((d * Math.PI) / 180), 0, 3 * Math.sin((d * Math.PI) / 180)]));
const eye = (degrees: number) => [Math.cos((degrees * Math.PI) / 180), 0, Math.sin((degrees * Math.PI) / 180)] as const;

describe('nearestTo', () => {
  const pictures = from(0, 5, 11, 20, 27, 40, 46, 60);

  it('takes the four taken from nearest, and trusts the nearest most', () => {
    const { chosen, off } = nearestTo(pictures, eye(9));
    expect(chosen.map(({ picture }) => picture)).toEqual([2, 1, 0, 3]);
    expect(off).toBeCloseTo(2, 4);
    expect(chosen.reduce((sum, { weight }) => sum + weight, 0)).toBeCloseTo(1, 6);
    expect(chosen[0].weight).toBeGreaterThan(chosen[1].weight);
  });

  it('never jumps from one picture to another', () => {
    const weights = (degrees: number) => {
      const all = new Float64Array(8);
      for (const { picture, weight } of nearestTo(pictures, eye(degrees)).chosen) all[picture] = weight;
      return all;
    };
    for (let at = 0; at < 60; at += 0.05) {
      const [a, b] = [weights(at), weights(at + 0.05)];
      a.forEach((weight, i) => expect(Math.abs(weight - b[i])).toBeLessThan(0.02));
    }
  });

  it('makes do with fewer pictures', () => {
    const { chosen } = nearestTo(from(0, 8), eye(2));
    expect(chosen.map(({ picture }) => picture)).toEqual([0, 1]);
    expect(chosen.every(({ weight }) => weight > 0)).toBe(true);
  });
});

it('turns into the paint where nobody filmed', () => {
  expect([0, 12, 20, 28, 90].map(shareFrom)).toEqual([1, 1, 0.5, 0, 0]);
});

describe('mirroring', () => {
  const at = spark.indexOf('vRgba = rgba;');
  const shader = spark.slice(spark.lastIndexOf('void main() {', at) - 4000, at + 200);

  it('finds its places in the shader of the Spark that is installed, with the light in it and without', () => {
    const [plain, inLight] = [mirroring(shader)!, mirroring(lit(shader)!)!];
    expect(plain).toContain('mirroredIn(');
    expect(plain).not.toContain('litColour(');
    // After the light, which is for the paint.
    expect(inLight.indexOf('mirroredIn(rgba.rgb')).toBeGreaterThan(inLight.indexOf('rgba.rgb = litColour('));
    expect(inLight.lastIndexOf('vRgba = rgba;')).toBeGreaterThan(inLight.indexOf('mirroredIn(rgba.rgb'));
    expect(mirroring('void main() {}')).toBeNull();
  });

  it('reads the marks the way they were written', () => {
    expect(WORDS).toBe(2); // Two numbers a pixel, see the texture and `marks` in the shader.
  });
});
