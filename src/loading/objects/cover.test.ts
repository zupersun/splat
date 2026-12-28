import { expect, test } from 'vitest';
import { cross, dot, plus, scale, unit, type Splat, type Vector } from '../splats';
import { cover } from './cover';
import { egg, within, type Shape } from './shape';

const [RED, BLUE]: [Vector, Vector] = [[1, 0, 0], [0, 0, 1]];
/** A small box with round edges, red on the left and blue on the right. */
const box: Shape = {
  distance: (place) => within(place.map((value) => Math.abs(value) - 0.25), 0.05),
  colour: ([x]) => (x < 0.03 ? RED : BLUE),
};
const splats = cover(box);

/** How many times its reach a place is away from a splat, or nothing if it is not on it. */
const away = ({ place, out, along, length, width }: Splat, at: Vector) => {
  const gap = plus(at, scale(place, -1));
  return Math.abs(dot(gap, out)) > 0.01 ? Infinity : Math.hypot((dot(gap, along) / length) ** 2, (dot(gap, cross(out, along)) / width) ** 2) ** 0.5;
};

test('leaves no gap, also not where two colours meet', () => {
  for (let x = -0.24; x < 0.241; x += 0.004) for (const [y, z] of [[0.11, 0.25], [-0.07, -0.25], [0.25, 0.02], [0.23536, 0.23536]] as const) {
    if (Math.abs(x) > 0.2 && y < 0.25 && z < 0.25 && y > 0.2) continue; // A corner, which is round.
    const at: Vector = [x, y, z];
    if (Math.abs(box.distance(at)) > 0.003) continue;
    expect(Math.min(...splats.map((splat) => away(splat, at))), at.join()).toBeLessThan(1.35);
  }
});

test('keeps each colour on its own side', () => {
  for (const splat of splats) {
    const past = splat.colour[0] > 0 ? 1 : -1;
    // As far as it can be seen, which is 1.4 times its reach.
    const reach = 1.4 * Math.max(Math.abs(splat.along[0]) * splat.length, Math.abs(cross(splat.out, splat.along)[0]) * splat.width);
    expect((splat.place[0] - 0.03) * past + reach).toBeLessThan(0.009);
  }
});

test('a mirror knows everywhere which way it faces', () => {
  // Reflections turn by twice as much as the surface, so a small mistake shows.
  const middle: Vector = [0.45, 0.3, 0.2];
  const mirror: Shape = { metal: 1, distance: (place) => egg(place, [0, 0, 0], middle), colour: () => [1, 1, 1] };
  const laid = cover(mirror);
  for (const { place, out, along, length, width, bend, metal } of laid) {
    expect(metal).toBe(1);
    const across = cross(out, along);
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0.8, 0.8]] as const) {
      const at = plus(place, plus(scale(along, a * length), scale(across, b * width)));
      const real = unit(at.map((value, axis) => value / middle[axis]! ** 2) as Vector);
      const lean = plus(scale(along, bend[0] * a + (bend[2] * b * width) / length), scale(across, bend[1] * b + bend[2] * a));
      expect(dot(unit(plus(out, lean)), real)).toBeGreaterThan(Math.cos(0.035));
    }
  }
});
