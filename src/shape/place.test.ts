import { describe, expect, it } from 'vitest';
import { goneAround, levelIn, placeOf } from './place';
import { ring, shoot } from './testBox';
import { chain, dice, dot, transpose, turn, turnAround, type Motion, type Vec3 } from './vec';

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

/** The same camera, with the phone rolled clockwise by so many degrees. */
const rolled = (camera: Motion, degrees: number) => chain({ R: turnAround([0, 0, 1], (-degrees * Math.PI) / 180), t: [0, 0, 0] }, camera);

it.each([['upside down', () => 180], ['sideways', () => 90], ['turned halfway through', (i: number) => (i < 15 ? 0 : 180)], ['turned slowly', (i: number) => i * 12]])('knows what is up from the motion sensor when the phone is held %s', (_, roll) => {
  const half: Vec3 = [0.4, 0.4, 0.4];
  const shots = ring(30, 1.6).map((level, i) => {
    const camera = rolled(level, roll(i));
    return { ...shoot(half, camera, camera, i, { size: 80 }), up: turn(camera.R, [0, 1, 0]) };
  });
  const { up } = placeOf(shots, []);
  expect(up[1]).toBeGreaterThan(0.999);
});

it('goes by the pictures when the motion sensor speaks of something else', () => {
  const shots = ring(30, 1.6).map((camera, i) => ({ ...shoot([0.4, 0.4, 0.4], camera, camera, i, { size: 80 }), up: [1, 0, 0] as Vec3 }));
  expect(placeOf(shots, []).up[1]).toBeGreaterThan(0.99);
});

it('tells how far the phone went around the object, from wherever it began', () => {
  const half: Vec3 = [0.4, 0.4, 0.4];
  const all = ring(36, 1.6).map((camera, i) => ({ ...shoot(half, camera, camera, i, { size: 80 }), up: turn(camera.R, [0, 1, 0]) }));
  expect(goneAround(all, [])).toBeCloseTo(350, 0);
  for (const from of [0, 13, 30]) expect(goneAround([...all, ...all].slice(from, from + 10), [])).toBeCloseTo(90, -1);
  expect(goneAround(all.slice(4, 5), [])).toBe(0);
});

describe('which way is up in each picture', () => {
  const cameras = new Map(ring(6, 1.4).map((camera, picture) => [picture, camera] as const));
  const UP: Vec3 = [0, 1, 0];
  const felt = [...cameras.values()].map(({ R }) => turn(R, UP));
  const close = (a: Vec3 | undefined, b: Vec3) => b.forEach((v, k) => expect(a?.[k]).toBeCloseTo(v));

  it('comes from the phone, and one that felt nothing gets what the others say', () => {
    const level = levelIn(cameras, felt.map((up, i) => (i === 2 ? undefined : up)), () => [1, 0, 0]);
    for (let i = 0; i < 6; i++) close(level(i).up, felt[i]);
    // The same level direction in all of them.
    const [a, b] = [0, 3].map((i) => turn(transpose(cameras.get(i)!.R), level(i).across!));
    close(a, b);
    expect(dot(a, UP)).toBeCloseTo(0);
  });

  it('comes from the table when no phone said so, or is not known', () => {
    close(levelIn(cameras, [], () => UP)(4).up, felt[4]);
    expect(levelIn(cameras, [], () => undefined)(4)).toEqual({});
  });
});
