import { expect, it } from 'vitest';
import type { Sightings } from '../shape/cameras/features';
import { orientationToQuaternion, type Quaternion } from './motion';
import { SideFinder, turnTo, type Look } from './sides';

// A drum with a colourful side stands on a speckled floor, and the phone looks at it from 60 cm.
const DEGREES = Math.PI / 180;
const [WIDE, HIGH] = [540, 960];
const FOCAL = 0.78 * HIGH;
const DOWN = 35;
const FAR = 0.6;
const DRUM = { radius: 0.06, height: 0.12 };

/** Numbers that look random but are the same every time. */
const noise = (i: number, k = 0) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
type Spot = [number, number, number];
const floor: Spot[] = Array.from({ length: 260 }, (_, i) => [(noise(i, 1) - 0.5) * 1.2, (noise(i, 2) - 0.5) * 1.2, noise(i, 3) * 0.02]);
const onDrum = Array.from({ length: 160 }, (_, i) => ({ angle: noise(i, 4) * 360, z: noise(i, 5) * DRUM.height }));

/** The phone stands at `around` degrees, clockwise, and the drum was turned by `turned`. The phone itself is rolled clockwise by `roll`. */
function picture(around: number, turned: number, hand = 0, roll = 0) {
  const [s, c] = [Math.sin(around * DEGREES), Math.cos(around * DEGREES)];
  const [sd, cd] = [Math.sin(DOWN * DEGREES), Math.cos(DOWN * DEGREES)];
  // At first the phone is south of the drum and faces north.
  const forward: Spot = [s * cd, c * cd, -sd], level: Spot = [c, -s, 0], under: Spot = [-s * sd, -c * sd, -cd];
  const [sr, cr] = [Math.sin(roll * DEGREES), Math.cos(roll * DEGREES)];
  const right = level.map((v, k) => v * cr + under[k] * sr) as Spot, below = level.map((v, k) => under[k] * cr - v * sr) as Spot;
  const eye: Spot = [-forward[0] * FAR, -forward[1] * FAR, -forward[2] * FAR + DRUM.height / 2];
  const dot = (a: Spot, b: Spot) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

  const seen: { x: number; y: number; id: number }[] = [];
  const show = (p: Spot, id: number) => {
    const d: Spot = [p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]];
    const z = dot(d, forward);
    const [x, y] = [WIDE / 2 + (FOCAL * dot(d, right)) / z, HIGH / 2 + (FOCAL * dot(d, below)) / z];
    if (x > 0 && y > 0 && x < WIDE && y < HIGH) seen.push({ x, y, id });
  };
  floor.forEach((p, i) => { if (Math.hypot(p[0], p[1]) > 0.1) show(p, i); });
  // Compass angles, seen from above. South is where the first picture is taken from.
  const facing = around + 180;
  if (!hand) onDrum.forEach(({ angle, z }, i) => {
    const at = angle + turned;
    if (Math.abs(turnTo(facing, at)) < 60) show([Math.sin(at * DEGREES) * DRUM.radius, Math.cos(at * DEGREES) * DRUM.radius, z], 1000 + i);
  });

  const n = seen.length;
  const look = new Uint8Array(n * 128);
  seen.forEach(({ id }, i) => { for (let k = 0; k < 128; k++) look[i * 128 + k] = noise(id, k + 10) < 0.2 ? 130 : 5; });
  const sightings = {
    width: WIDE, height: HIGH, n, look,
    x: Float32Array.from(seen, (p) => p.x), y: Float32Array.from(seen, (p) => p.y), scale: new Float32Array(n).fill(2), angle: new Float32Array(n),
  } as unknown as Sightings;

  const [width, height] = [135, 240];
  const rgb = new Uint8Array(width * height * 3);
  for (let v = 0; v < height; v++) for (let u = 0; u < width; u++) {
    const [a, b] = [((u + 0.5) * 4 - WIDE / 2) / FOCAL, ((v + 0.5) * 4 - HIGH / 2) / FOCAL];
    const ray: Spot = [0, 1, 2].map((k) => forward[k] + a * right[k] + b * below[k]) as Spot;
    const A = ray[0] ** 2 + ray[1] ** 2, B = eye[0] * ray[0] + eye[1] * ray[1], C = eye[0] ** 2 + eye[1] ** 2 - DRUM.radius ** 2;
    const inside = B * B - A * C;
    const t = (-B - Math.sqrt(Math.max(0, inside))) / A;
    const z = eye[2] + t * ray[2];
    let colour = [120, 115, 105];
    if (inside > 0 && z > 0 && z < DRUM.height) {
      const side = Math.floor((((Math.atan2(eye[0] + t * ray[0], eye[1] + t * ray[1]) / DEGREES - turned) % 360) + 720) % 360 / 30);
      colour = hand ? [0, 1, 2].map((k) => 255 * noise(Math.floor(u / 12) + Math.floor(v / 12) * 40, k + 20 * hand)) : [0, 1, 2].map((k) => 255 * noise(side * 3 + (z > DRUM.height / 2 ? 50 : 0), k));
    }
    rgb.set(colour, (v * width + u) * 3);
  }
  // Clockwise is the other way round for the browser's compass.
  const [x, y, z, w] = orientationToQuaternion(-around, 90 - DOWN, 0);
  const [q, p] = [Math.sin((-roll * DEGREES) / 2), Math.cos((-roll * DEGREES) / 2)];
  return { sightings, small: { width, height, rgb }, held: [x * p + y * q, y * p - x * q, z * p + w * q, w * p - z * q] as Quaternion };
}

function watch(moments: { around: number; turned: number; hand?: boolean; roll?: number }[], hasSensor = true): Look[] {
  const finder = new SideFinder();
  return moments.map(({ around, turned, hand, roll }, i) => {
    // The hand looks different in every picture.
    const { sightings, small, held } = picture(around, turned, hand ? i : 0, roll);
    return finder.add(sightings, small, hasSensor ? held : undefined, i ? {} : { tap: { x: 0.5, y: 0.5 } });
  });
}
const sides = (looks: Look[]) => looks.filter((l) => !l.unsure).map((l) => l.side);

it('counts sides when the person walks around', () => {
  const looks = watch(Array.from({ length: 13 }, (_, i) => ({ around: i * 10, turned: 0 })));
  expect(looks.every((l) => !l.unsure && l.stand === 0)).toBe(true);
  expect(Math.abs(looks[12].side - 120)).toBeLessThan(12);
});

it('counts sides without a motion sensor too, but does not claim to know the height', () => {
  const looks = watch(Array.from({ length: 7 }, (_, i) => ({ around: i * 10, turned: 0 })), false);
  expect(looks.at(-1)!.side).toBeGreaterThan(40);
  expect(looks.at(-1)!.side).toBeLessThan(80);
  expect(new Set(looks.map((l) => l.down)).size).toBe(1);
});

it('counts the same when the object is turned a little at a time in front of a still phone', () => {
  // Turning it anticlockwise brings up the sides that walking clockwise would.
  const looks = watch([0, 0, 15, 15, 30, 30, 45, 45].map((by, i) => ({ around: (i % 2) * 2, turned: -by })));
  const reached = sides(looks).at(-1)!;
  expect(Math.abs(reached)).toBeGreaterThan(30);
  expect(Math.abs(reached)).toBeLessThan(65);
  expect(looks.at(-1)!.stand).toBeGreaterThan(0);
});

it('notices a big turn under a hand, and says that its size is a guess', () => {
  const at = (turned: number, hand = false) => [0, 2, 4].map((around) => ({ around, turned, hand }));
  const looks = watch([...at(0), ...at(0, true), ...at(-90)]);
  expect(looks.slice(3, 6).every((l) => l.unsure)).toBe(true);
  expect(looks.at(-1)).toMatchObject({ unsure: false, stand: 1 });
  expect(looks.some((l) => l.guessed)).toBe(true);
});

it('knows the side again when the hand only came and went', () => {
  const at = (hand = false) => [0, 2, 4].map((around) => ({ around, turned: 0, hand }));
  const looks = watch([...at(), ...at(true), ...at()]);
  expect(looks.at(-1)).toMatchObject({ unsure: false, stand: 0 });
  expect(Math.abs(looks.at(-1)!.side)).toBeLessThan(10);
});

/** Films, pauses, and films on. After the pause the sensor counts from another zero, as an iPhone's may. */
function pauseIn(before: { around: number; turned: number }[], after: { around: number; turned: number }[], jump: number): Look[] {
  const finder = new SideFinder();
  const film = (moments: typeof before, newZero: number, first: object) => moments.map(({ around, turned }, i) => {
    const { sightings, small } = picture(around, turned);
    return finder.add(sightings, small, orientationToQuaternion(newZero - around, 90 - DOWN, 0), i ? {} : first);
  });
  film(before, 0, { tap: { x: 0.5, y: 0.5 } });
  return film(after, jump, { afterPause: true });
}
const lap = (from: number, to: number, turned = 0) => Array.from({ length: Math.abs(to - from) / 5 + 1 }, (_, i) => ({ around: from + i * 5 * Math.sign(to - from), turned }));

it('goes on counting from the same side after a pause, even when the sensor has a new zero', () => {
  for (const jump of [0, 100, -140]) {
    const looks = pauseIn(lap(0, 60), lap(60, 100), jump);
    expect(looks.at(-1)).toMatchObject({ unsure: false, round: false });
    expect(Math.abs(looks.at(-1)!.side - 100), `new zero at ${jump}`).toBeLessThan(15);
    expect(looks.some((l) => l.round || l.guessed)).toBe(false);
  }
});

it('goes on from what was kept as if it had never stopped', () => {
  const moments = [0, 0, 15, 15, 30, 30, 45, 45].map((by, i) => ({ around: (i % 2) * 2 + i, turned: -by }));
  let finder = new SideFinder();
  const looks = moments.map(({ around, turned }, i) => {
    finder = SideFinder.from(structuredClone(finder.findings));
    const { sightings, small, held } = picture(around, turned);
    return finder.add(sightings, small, held, i ? {} : { tap: { x: 0.5, y: 0.5 } });
  });
  expect(looks).toEqual(watch(moments));
});

it('says that it guesses when the object shows another side after a pause', () => {
  const looks = pauseIn(lap(0, 60), lap(60, 80, -140), 0);
  expect(looks.at(-1)!.unsure).toBe(false);
  expect(looks.some((l) => l.guessed)).toBe(true);
});

it('knows a side again without counting a full circle that nobody went', () => {
  // More than half way round, then the object is turned back to a side from before.
  const looks = watch([...lap(0, 220), ...[220, 222, 224].map((around) => ({ around, turned: 0, hand: true })), ...[220, 222, 224].map((around) => ({ around, turned: 150 }))]);
  const reached = sides(looks);
  expect(looks.at(-1)).toMatchObject({ unsure: false, round: false });
  expect(Math.max(...reached) - Math.min(...reached)).toBeLessThan(260);
});

it('puts itself right by an outline that comes later, also for the pictures since', () => {
  const finder = new SideFinder();
  const add = (around: number, aim: object) => { const { sightings, small, held } = picture(around, 0); return finder.add(sightings, small, held, aim); };
  // The tap was well beside the middle of the object, and following it keeps that mistake.
  add(0, { picture: 0, tap: { x: 0.62, y: 0.5 } });
  add(5, { picture: 1 });
  expect(add(10, { picture: 2 }).place.x).toBeGreaterThan(0.56);
  const right = add(15, { picture: 3, outlined: [{ picture: 1, x: 0.5, y: 0.5 }] });
  expect(right.place.x).toBeGreaterThan(0.45);
  expect(right.place.x).toBeLessThan(0.55);
  expect(add(20, { picture: 4, outlined: [{ picture: 4, x: 0.51, y: 0.5 }] }).place.x).toBe(0.51);
});

it('takes a dark picture for no view at all, and goes on from the one before', () => {
  const finder = new SideFinder();
  const looks = [0, 5, 10, 15, 20, 25].map((around, i) => {
    const { sightings, small, held } = picture(around, 0);
    const dark = { ...sightings, n: 0, x: new Float32Array(0), y: new Float32Array(0) } as Sightings;
    return finder.add(i === 3 ? dark : sightings, small, held, i ? {} : { tap: { x: 0.5, y: 0.5 } });
  });
  expect(looks.map(({ unsure }) => unsure)).toEqual([false, false, false, true, false, false]);
  expect(looks.some(({ guessed }) => guessed)).toBe(false);
  expect(Math.abs(looks[5].side)).toBeCloseTo(25, -1);
});

it('is not thrown off by a side that looks somewhat different when nobody touches a plain object', () => {
  const finder = new SideFinder();
  // After one short step half of its colours are others. The long steps after that have no earlier picture from about the same place.
  const looks = [0, 8, 24, 40, 56, 72, 88].map((around, i) => {
    const { small, held } = picture(around, 0);
    // Without landmarks of its own.
    const plain = picture(around, 0, 1);
    if (i) small.rgb.forEach((value, k) => { small.rgb[k] = (value + plain.small.rgb[k]) / 2; });
    return finder.add(plain.sightings, small, held, i ? {} : { tap: { x: 0.5, y: 0.5 } });
  });
  expect(looks.filter((l) => l.unsure)).toEqual([]);
});

it.each([['sideways', () => 90], ['upside down', () => 180], ['turned halfway through', (i: number) => (i < 6 ? 0 : 90)], ['turned slowly', (i: number) => i * 15]])('counts the same sides when the phone is held %s', (_, roll) => {
  const looks = watch(Array.from({ length: 13 }, (_, i) => ({ around: i * 10, turned: 0, roll: roll(i) })));
  expect(looks.filter((l) => l.unsure || l.stand > 0)).toEqual([]);
  expect(Math.abs(looks.at(-1)!.side - 120)).toBeLessThan(12);
});

it('still sees that the object was turned after the phone was', () => {
  const looks = watch([
    ...Array.from({ length: 4 }, (_, i) => ({ around: i * 10, turned: 0 })),
    ...Array.from({ length: 4 }, (_, i) => ({ around: 30 + i * 10, turned: 0, roll: 90 })),
    ...[1, 2].map(() => ({ around: 60, turned: 0, hand: true, roll: 90 })),
    ...Array.from({ length: 4 }, (_, i) => ({ around: 60 + i * 10, turned: 100, roll: 90 })),
  ]);
  expect(looks[7].stand).toBe(0);
  expect(looks.at(-1)!.stand).toBe(1);
});
