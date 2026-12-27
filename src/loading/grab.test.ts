import { describe, expect, it } from 'vitest';
import { partUnder } from './grab';
import { cube } from './objects/testing';
import { rotate, type Quaternion } from './spin';
import { construction, type Vector } from './splats';

const splats = construction(cube);
const still: Quaternion = [0, 0, 0, 1];
const about = (axis: Vector, angle: number): Quaternion => [...axis.map((value) => value * Math.sin(angle / 2)), Math.cos(angle / 2)] as Quaternion;
const near = (a: Vector, b: Vector) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

describe('partUnder', () => {
  it('finds the side that faces the viewer, not the one behind it', () => {
    expect(near(partUnder(splats, still, 0, 0)!, [0, 0, 1])).toBeLessThan(0.12);
  });

  it('knows which side that is once the object was turned', () => {
    expect(near(partUnder(splats, about([0, 1, 0], Math.PI), 0, 0)!, [0, 0, -1])).toBeLessThan(0.12);
    expect(near(partUnder(splats, about([1, 0, 0], Math.PI / 2), 0, 0)!, [0, 1, 0])).toBeLessThan(0.12);
  });

  it('allows for near things looking larger', () => {
    // As draw.ts shows it: a place at depth z is seen 7.5 / (7.5 - z) times as far from the middle.
    const rotation = about([0.6, 0.8, 0], 0.7);
    const [x, y, z] = rotate(rotation, [0.5, -0.4, 1]);
    const larger = 7.5 / (7.5 - z);
    expect(near(partUnder(splats, rotation, x * larger, y * larger)!, [0.5, -0.4, 1])).toBeLessThan(0.12);
  });

  it('finds nothing beside the object', () => {
    expect(partUnder(splats, still, 1.6, 0)).toBeNull();
  });
});
