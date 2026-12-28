import { expect, test } from 'vitest';
import { LENS, type Quaternion } from './motion';
import { cameraOf, MISFIT, Surface, type Filmed } from './surface';

const [WIDTH, HEIGHT] = [96, 128];
const FOCAL = LENS * HEIGHT;
const CORNERS = [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z) => [x, y, z])));

/** A phone that looks at the middle of the scene from this side, clockwise in degrees, and from so far above. */
function lookFrom(side: number, down: number): Quaternion {
  const [yaw, pitch] = [(-side * Math.PI) / 360, ((90 - down) * Math.PI) / 360];
  // First raised from lying on its back, then turned about up.
  return [Math.sin(pitch) * Math.cos(yaw), Math.sin(pitch) * Math.sin(yaw), Math.cos(pitch) * Math.sin(yaw), Math.cos(pitch) * Math.cos(yaw)];
}

/** Where a place on the object is in the picture. */
function seen(turn: Quaternion, [x, y, z]: number[], far = 6): [number, number] {
  const R = cameraOf(turn, 0);
  const [a, b, c] = [0, 1, 2].map((r) => R[r * 3] * x + R[r * 3 + 1] * y + R[r * 3 + 2] * z);
  return [(FOCAL * a) / (c + far) + WIDTH / 2, (FOCAL * b) / (c + far) + HEIGHT / 2];
}

/** The outline of a cube that is 2 wide. */
function cube(picture: number, side: number, down = 35, more: Partial<Filmed> = {}): Filmed {
  const turn = lookFrom(side, down);
  const points = CORNERS.map((corner) => seen(turn, corner));
  const mask = new Uint8Array(WIDTH * HEIGHT);
  for (let i = 0; i < mask.length; i++) {
    const [x, y] = [(i % WIDTH) + 0.5, Math.floor(i / WIDTH) + 0.5];
    // Outside when some line through two corners has all of the cube on the other side.
    const isOutside = points.some(([ax, ay]) => points.some(([bx, by]) => {
      const off = (px: number, py: number) => (bx - ax) * (py - ay) - (by - ay) * (px - ax);
      return Math.hypot(bx - ax, by - ay) > 1e-6 && off(x, y) < -1e-6 && points.every(([px, py]) => off(px, py) > -1e-6);
    }));
    if (!isOutside) mask[i] = 255;
  }
  return { picture, turn, offset: 0, lay: 0, isUseful: true, outline: { mask, width: WIDTH, height: HEIGHT }, ...more };
}

const around = (from: number, to: number, step = 10) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);
const filmed = (sides: number[], more: Partial<Filmed> = {}) => {
  const surface = new Surface();
  sides.forEach((side, i) => surface.show(cube(i, side, 35, more)));
  return surface;
};
/** Not all: near the lower edge a side faces down, away from the phone. */
const MOST = 0.75;
const litTowards = (surface: Surface, x: number, y: number, z: number) => {
  const some = surface.dots(0).filter(({ normal }) => normal[0] * x + normal[1] * y + normal[2] * z > 0.9);
  return some.filter(({ lit }) => lit).length / some.length;
};

test('a side lights up once it was filmed from a few places', () => {
  const surface = filmed(around(-20, 20));
  // Of what faces somebody who stands there.
  const eye = cameraOf(lookFrom(0, 35), 0).slice(6);
  const facing = surface.dots(0).filter(({ normal }) => normal[0] * eye[0] + normal[1] * eye[1] + normal[2] * eye[2] < -0.6);
  expect(facing.filter(({ lit }) => lit).length / facing.length).toBeGreaterThan(0.85);
  expect(litTowards(surface, 0, 1, 0)).toBe(0);
});

test('going all the way round lights up everything but the underside', () => {
  const surface = filmed(around(0, 350, 15));
  for (const [x, y, z] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1]]) expect(litTowards(surface, x, y, z)).toBeGreaterThan(MOST);
  expect(litTowards(surface, 0, 0, -1)).toBe(0);
});

test('many pictures from one place light up nothing', () => {
  expect(filmed([0, 1, 0, 2, 1, 0]).dots(0).some(({ lit }) => lit)).toBe(false);
});

test('what the build cannot use lights up nothing', () => {
  expect(filmed(around(-20, 20), { isUseful: false }).dots(0).some(({ lit }) => lit)).toBe(false);
});

test('ways that the object lay in are kept apart', () => {
  const surface = filmed(around(-20, 20));
  surface.show(cube(9, 0, 35, { lay: 1 }));
  expect(surface.dots(1).some(({ lit }) => lit)).toBe(false);
  expect(surface.dots(0).some(({ lit }) => lit)).toBe(true);
});

/** Where the line of sight through a place in the picture meets the cube. */
function onCube(turn: Quaternion, x: number, y: number): number[] | undefined {
  const R = cameraOf(turn, 0);
  const back = (a: number, b: number, c: number) => [0, 1, 2].map((k) => R[k] * a + R[k + 3] * b + R[k + 6] * c);
  const [eye, way] = [back(0, 0, -6), back(((x - 0.5) * WIDTH) / FOCAL, ((y - 0.5) * HEIGHT) / FOCAL, 1)];
  const near = Math.max(...eye.map((e, k) => (-Math.sign(way[k]) - e) / way[k]));
  const at = eye.map((e, k) => e + near * way[k]);
  return at.every((v) => Math.abs(v) < 1.001) ? at : undefined;
}

/** How far dots slide on the cube when the phone goes from one side to the other, in shares of its width: that of the middle one, and how many there were. */
function slide(surface: Surface, from: number, to: number): { middle: number; count: number } {
  const [a, b] = [from, to].map((side) => {
    const { turn, outline } = cube(0, side, 38);
    const place = surface.locate(0, turn, 0, outline)!;
    return { turn, spots: surface.view(0, turn, 0, place, WIDTH, HEIGHT, place.far)!.spots };
  });
  const slides = a.spots.flatMap(({ id, x, y }) => {
    const [now, spot] = [b.spots.find((other) => other.id === id), onCube(a.turn, x, y)];
    if (!now || !spot) return [];
    const [u, v] = seen(b.turn, spot);
    return [Math.hypot(u - now.x * WIDTH, v - now.y * HEIGHT) / ((2 * FOCAL) / 6)];
  }).sort((p, q) => p - q);
  return { middle: slides[slides.length >> 1], count: slides.length };
}

test('the dots lie on the object, and stay there when the phone moves on', () => {
  const surface = filmed(around(0, 350, 15));
  const { turn, outline } = cube(0, 52, 40);
  const place = surface.locate(0, turn, 0, outline)!;
  const { spots } = surface.view(0, turn, 0, place, WIDTH, HEIGHT, place.far)!;
  const inside = spots.filter(({ x, y }) => outline.mask![Math.floor(y * HEIGHT) * WIDTH + Math.floor(x * WIDTH)] > 0);
  expect(inside.length / spots.length).toBeGreaterThan(0.95);
  const moved = slide(surface, 52, 72);
  expect(moved.count).toBeGreaterThan(50);
  expect(moved.middle).toBeLessThan(0.08);
});

test('they stay there when only the front was filmed, though nobody knows how deep it is', () => {
  expect(slide(filmed(around(-30, 30)), -10, 10).middle).toBeLessThan(0.15);
});

test('what one sees of it goes across the picture when the phone goes around it', () => {
  const surface = filmed(around(0, 350, 15));
  const [from, to] = [lookFrom(0, 35), lookFrom(12, 35)];
  const place = surface.locate(0, from, 0, cube(0, 0).outline)!;
  const { dx, dy } = surface.passing(0, from, to, 0, place, WIDTH, HEIGHT);
  // Halfway between the middle of the front and that of the top.
  const [before, after] = [from, to].map((turn) => seen(turn, [0, -0.7, 0.7]));
  const real = (after[0] - before[0]) / WIDTH;
  expect(dx / real).toBeGreaterThan(0.6);
  expect(dx / real).toBeLessThan(1.5);
  expect(Math.abs(dy)).toBeLessThan(0.02);
  expect(surface.passing(0, from, from, 0, place, WIDTH, HEIGHT).dx).toBeCloseTo(0);
});

test('the dots are spread evenly, and keep their places while the shape becomes clearer', () => {
  const surface = filmed(around(0, 180, 15));
  const shown = () => {
    const { turn, outline } = cube(0, 90);
    const place = surface.locate(0, turn, 0, outline)!;
    return surface.view(0, turn, 0, place, WIDTH, HEIGHT, place.far)!;
  };
  const { spots, apart } = shown();
  const nearest = spots.filter(({ facing }) => facing > 0.8).map((a) => Math.min(...spots.filter((b) => b !== a).map((b) => Math.hypot((a.x - b.x) * WIDTH, (a.y - b.y) * HEIGHT))) / HEIGHT);
  expect(Math.min(...nearest)).toBeGreaterThan(0.4 * apart);
  expect(Math.max(...nearest)).toBeLessThan(1.8 * apart);
  around(195, 345, 15).forEach((side, i) => surface.show(cube(20 + i, side)));
  const later = new Set(shown().spots.map(({ id }) => id));
  expect(spots.filter(({ id }) => later.has(id)).length / spots.length).toBeGreaterThan(0.7);
});

test('something else in its place does not fit', () => {
  const surface = filmed(around(0, 350, 15));
  const { turn, outline } = cube(0, 20);
  expect(surface.locate(0, turn, 0, outline)!.off).toBeLessThan(MISFIT);
  const flat = { ...outline, mask: outline.mask!.map((value, i) => (Math.abs(Math.floor(i / WIDTH) - HEIGHT / 2) < 6 ? value : 0)) };
  expect(surface.locate(0, turn, 0, flat)!.off).toBeGreaterThan(MISFIT);
});

test('a turned object is seen as if the phone had gone round it', () => {
  const [there, turned] = [cameraOf(lookFrom(70, 35), 0), cameraOf(lookFrom(30, 35), 40)];
  there.forEach((value, i) => expect(turned[i]).toBeCloseTo(value));
});

test('it does not matter how far away the phone is held', () => {
  const surface = new Surface();
  around(0, 350, 15).forEach((side, i) => {
    const near = cube(i, side);
    const { mask } = near.outline;
    if (i % 2) near.outline.mask = mask!.map((_, k) => {
      const [x, y] = [k % WIDTH, Math.floor(k / WIDTH)].map((v, axis) => Math.round((v - [WIDTH, HEIGHT][axis] / 2) * 1.4 + [WIDTH, HEIGHT][axis] / 2));
      return x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT ? 0 : mask![y * WIDTH + x];
    });
    surface.show(near);
  });
  expect(litTowards(surface, 1, 0, 0)).toBeGreaterThan(MOST);
});

test('the same picture again replaces what it said before', () => {
  const surface = filmed(around(-20, 20));
  around(-20, 20).forEach((side, i) => surface.show(cube(i, side, 35, { isUseful: false })));
  expect(surface.dots(0).some(({ lit }) => lit)).toBe(false);
});
