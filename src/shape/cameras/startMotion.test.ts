import { makeRng } from 'splat.js/geometry';
import { describe, expect, it } from 'vitest';
import { startMotion } from './startMotion';
import { degreesApart, dot, move, multiply, normalize, subtract, turn, type Motion, type Vec3 } from '../vec';

const FOCAL = 720;
/** The lens is only assumed, and a little off. */
const ASSUMED = 768;

/** Two pictures of a table, taken `degrees` apart on the way around it, with a few things on it. A tenth of the matches are wrong. */
function filmed(seed: number, degrees: number, { low = 0.02, count = 300 } = {}) {
  const random = makeRng(seed);
  const noise = () => (random() + random() + random() - 1.5) * 0.8;
  const camera = (angle: number): Motion => {
    const at: Vec3 = [1.1 * Math.sin(angle), -1.2, -1.1 * Math.cos(angle)];
    const z = normalize(subtract([0, 0, 0], at));
    const x = normalize([z[2], 0, -z[0]]);
    const y: Vec3 = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
    const R = [...x, ...y, ...z];
    return { R, t: turn(R, at).map((v) => -v) as Vec3 };
  };
  const [one, other] = [camera(0.4), camera(0.4 + (degrees * Math.PI) / 180)];
  const [first, second]: [[number, number][], [number, number][]] = [[], []];
  for (let k = 0; k < count; k++) {
    const place: Vec3 = [random() - 0.5, random() < 0.2 ? -random() * 0.1 : -random() * low, random() - 0.5];
    const seen = [one, other].map((c): [number, number] => {
      const [x, y, z] = move(c, place);
      return [((x / z) * FOCAL + noise()) / ASSUMED, ((y / z) * FOCAL + noise()) / ASSUMED];
    });
    if (k % 10 === 0) seen[1] = [seen[1][0] + (random() - 0.5) * 0.3, seen[1][1] + (random() - 0.5) * 0.3];
    first.push(seen[0]);
    second.push(seen[1]);
  }
  const R = multiply(other.R, [one.R[0], one.R[3], one.R[6], one.R[1], one.R[4], one.R[7], one.R[2], one.R[5], one.R[8]]);
  return { first, second, R, t: normalize(subtract(other.t, turn(R, one.t))) };
}

describe('startMotion', () => {
  it('finds how the phone moved above a table, though a wrong motion fits what is flat as well', () => {
    for (const degrees of [15, 30, 45]) for (const seed of [1, 2, 3, 4]) {
      const { first, second, R, t } = filmed(seed, degrees);
      const found = startMotion(first, second, ASSUMED)!;
      expect(degreesApart(found.pose.R, R)).toBeLessThan(5);
      expect(dot(found.pose.t, t)).toBeGreaterThan(0.94);
      expect(found.pose.goodFrac).toBeGreaterThan(0.97);
      expect(found.inliers.length).toBeGreaterThan(240);
    }
  });

  it('gives the same answer every time', () => {
    const { first, second } = filmed(5, 30);
    expect(startMotion(first, second, ASSUMED)).toEqual(startMotion(first, second, ASSUMED));
  });

  it('gives nothing for matches that no motion explains', () => {
    const random = makeRng(9);
    const anywhere = () => Array.from({ length: 60 }, (): [number, number] => [random() - 0.5, random() - 0.5]);
    expect((startMotion(anywhere(), anywhere(), ASSUMED)?.inliers.length ?? 0)).toBeLessThan(30);
    expect(startMotion([], [], ASSUMED)).toBeNull();
  });
});

