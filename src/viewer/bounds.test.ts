import { expect, it } from 'vitest';
import { objectBounds } from './bounds';

/** An evenly filled 2-unit cube of points centred on (5, 0, 0). */
function cube(): number[] {
  const points: number[] = [];
  for (let x = 0; x <= 10; x++)
    for (let y = 0; y <= 10; y++)
      for (let z = 0; z <= 10; z++) points.push(4 + x / 5, y / 5 - 1, z / 5 - 1);
  return points;
}

it('frames the object and ignores a few stray splats far away', () => {
  const points = cube();
  for (let i = 0; i < 60; i++) points.push(900, 900, 900);

  const { center, radius } = objectBounds(new Float32Array(points));
  expect(center[0]).toBeCloseTo(5, 1);
  expect(center[1]).toBeCloseTo(0, 1);
  expect(center[2]).toBeCloseTo(0, 1);
  // The cube's corners are 1.73 from its centre.
  expect(radius).toBeGreaterThan(1.2);
  expect(radius).toBeLessThan(1.8);
});

it('turns about the middle of the object, not the side with the most splats', () => {
  const points = cube();
  // A detailed label on one face: far more splats there than anywhere else.
  for (let i = 0; i < 4000; i++) points.push(6, 0, 0);
  expect(objectBounds(new Float32Array(points)).center[0]).toBeCloseTo(5, 1);
});
