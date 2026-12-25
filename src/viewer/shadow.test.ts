import { Quaternion, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { shadowOf, spreadOf } from './shadow';

/** A thin upright rod, 2 units long. */
const rod = new Float32Array(Array.from({ length: 101 }, (_, i) => [5, i / 50 - 1, 0]).flat());
const spread = spreadOf(rod, { center: [5, 0, 0], radius: 1 });

it('casts a small shadow standing up and a long one lying down', () => {
  const standing = shadowOf(spread, new Quaternion());
  expect(standing.xx).toBeCloseTo(0);
  expect(standing.zz).toBeCloseTo(0);

  const lying = shadowOf(spread, new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2));
  expect(lying.xx).toBeGreaterThan(0.3);
  expect(lying.zz).toBeCloseTo(0);
  // Lying down, it no longer reaches towards the floor.
  expect(lying.reach).toBeLessThan(standing.reach);
});

it('ignores strays outside the object', () => {
  const withStray = new Float32Array([...rod, 500, 0, 0]);
  const shadow = shadowOf(spreadOf(withStray, { center: [5, 0, 0], radius: 1 }), new Quaternion());
  expect(shadow.xx).toBeCloseTo(0);
});
