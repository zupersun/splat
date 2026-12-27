import { expect, test } from 'vitest';
import { cross, dot, plus, scale, type Splat, type Vector } from '../splats';
import { cover } from './cover';
import { within, type Shape } from './shape';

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
