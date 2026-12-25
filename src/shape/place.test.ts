import { expect, it } from 'vitest';
import { placeOf } from './place';
import { ring, shoot } from './testBox';
import { dice, type Vec3 } from './vec';

it('takes the table for the floor, not a side of the object, however few points the table has', () => {
  const random = dice(5);
  const half: Vec3 = [0.4, 0.4, 0.4];
  const rough = () => (random() + random() + random() - 1.5) * 0.01;
  const onObject = Array.from({ length: 2000 }, () => {
    const face = [0, 1, 3, 4, 5][Math.floor(random() * 5)]; // Nobody saw the underside.
    const p = half.map((h) => (random() * 2 - 1) * h) as Vec3;
    p[face >> 1] = face & 1 ? 0.4 : -0.4;
    return p.map((v) => v + rough()) as Vec3;
  });
  const onTable = Array.from({ length: 60 }, (): Vec3 => [(random() - 0.5) * 4, -0.4 + rough(), (random() - 0.5) * 4]);
  const shots = ring(30, 1.6).map((camera, i) => shoot(half, camera, camera, i, { size: 80 }));
  const { up, floor } = placeOf(shots, [...onObject, ...onTable]);
  expect(up[1]).toBeGreaterThan(0.995);
  expect(floor).toBeCloseTo(-0.4, 1);
});
