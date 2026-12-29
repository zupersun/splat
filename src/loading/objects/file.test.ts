import { expect, test } from 'vitest';
import { cross, dot, unit, type Vector } from '../splats';
import { LONGEST, SMALLEST } from './cover';
import { pack, unpack } from './file';

test('splats of every size and direction come out of the file as they went in', () => {
  const ways: Vector[] = [[1, 0, 0], [0, -1, 0], [0, 0, -1], [0.3, 0.9, -0.2], [-0.5, -0.6, 0.7]];
  const splats = ways.flatMap((way) => [SMALLEST, 0.03, LONGEST].map((length) => {
    const out = unit(way);
    return { place: [0.7, -1.1, 0.02] as Vector, out, along: unit(cross(out, [0.2, 0.5, 0.8])), length, width: SMALLEST, colour: [0.9, 0.4, 0] as Vector, bend: [0.3, 0, -0.1] as Vector, fade: [-0.7, 1] as [number, number], metal: 0.5, clear: 0.25 };
  }));
  unpack(pack(splats)).forEach((back, i) => {
    const splat = splats[i]!;
    for (const axis of [0, 1, 2]) {
      expect(back.place[axis]).toBeCloseTo(splat.place[axis]!, 3);
      expect(back.colour[axis]).toBeCloseTo(splat.colour[axis]!, 2);
    }
    [...back.bend, ...back.fade].forEach((value, at) => expect(value).toBeCloseTo([...splat.bend, ...splat.fade][at]!, 2));
    expect(dot(back.out, splat.out)).toBeGreaterThan(0.999999);
    expect(Math.abs(dot(back.along, splat.along))).toBeGreaterThan(0.999);
    expect(back.metal).toBeCloseTo(0.5, 2);
    expect(back.clear).toBeCloseTo(0.25, 2);
    expect(Math.abs(back.length / splat.length - 1)).toBeLessThan(0.02);
    expect(Math.abs(back.width / splat.width - 1)).toBeLessThan(0.02);
  });
});
