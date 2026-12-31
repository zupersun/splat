import { describe, expect, it } from 'vitest';
// @ts-expect-error It comes without types.
import { bundleAdjust as original } from '../../../node_modules/splat.js/src/sfm/ba.js';
import { bundleAdjust, type Problem } from './adjust';

/** Seven cameras partway round eighty points, with every sighting up to a pixel off and a few far off. They look from different sides, or nothing would tell the focal length. */
function scene(): Problem {
  const cams = [0, 1, 2, 3, 4, 5, 6].map((i) => {
    const [c, s] = [Math.cos(0.3 * i), Math.sin(0.3 * i)];
    return { R: [c, 0, s, 0, 1, 0, -s, 0, c], t: [0.03 * Math.sin(i * 5), 0.05 * i, 4 + 0.1 * Math.cos(i * 3)] };
  });
  const points = Array.from({ length: 80 }, (_, j) => [Math.sin(j * 7), Math.cos(j * 5), Math.sin(j * 3)]);
  // Sorted by camera, the way Splat.js hands them over.
  const obs = cams.flatMap(({ R, t }, ci) =>
    points.map((point, pi) => {
      const [x, y, z] = [0, 3, 6].map((row, k) => R[row] * point[0] + R[row + 1] * point[1] + R[row + 2] * point[2] + t[k]);
      return { ci, pi, u: (500 * x) / z + 480 + Math.sin(pi * 11 + ci) * (pi === 7 ? 30 : 1), v: (500 * y) / z + 270 + Math.cos(pi * 13 + ci) };
    }),
  );
  return { cams, points, obs, f: 520, cx: 480, cy: 270 } as Problem;
}

describe('bundleAdjust', () => {
  // The last is asked for when the cameras are found from the object alone.
  it.each([
    [true, true],
    [false, true],
    [false, false],
  ])('ends where the one in Splat.js does, but sooner, with lens distortion: %s, and focal length: %s', async (refineDistortion, refineF) => {
    const options = { maxIters: 30, huberPx: 4, refineDistortion, refineF };
    const [ours, theirs] = [scene(), scene()];
    const a = bundleAdjust(ours, options);
    const b = await original(theirs, options);
    expect(a.iters).toBeLessThan(b.iters);
    expect(a.rmsAfter).toBeLessThan(a.rmsBefore / 2);
    expect(Math.abs(a.f / b.f - 1)).toBeLessThan(1e-4);
    expect(a.k1).toBeCloseTo(b.k1, 3);
    expect(a.k2).toBeCloseTo(b.k2, 3);
    const numbers = ({ cams, points }: Problem) => [...cams.flatMap(({ R, t }) => [...R, ...t]), ...points.flat()];
    const expected = numbers(theirs);
    // A tenth of a pixel, where the points are.
    expect(Math.max(...numbers(ours).map((v, i) => Math.abs(v - expected[i])))).toBeLessThan(8e-4);
  });

  it('refuses what it cannot do', () => {
    expect(() => bundleAdjust(scene(), { refineAspect: true })).toThrow();
  });
});
