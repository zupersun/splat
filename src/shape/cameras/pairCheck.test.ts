import { expect, it } from 'vitest';
import { checkPair, type PairToCheck } from './pairCheck';
import { dice, move, normalize, turnAround, type Motion } from '../vec';

const FOCAL = 768;
/** Two pictures of the same room. `wrong` of every 10 matches only look alike, and the others are up to a pixel off. */
function pair(a: number, b: number, wrong: number, count = 200): PairToCheck & { right: Set<number> } {
  const random = dice(5);
  const motion: Motion = { R: turnAround(normalize([0.2, 1, 0.1]), 0.25), t: [-0.6, 0.1, 0.1] };
  const [x1, x2, right] = [new Float32Array(count * 2), new Float32Array(count * 2), new Set<number>()];
  const blur = () => ((random() - 0.5) * 2) / FOCAL;
  for (let k = 0; k < count; k++) {
    const [x, y, z] = [(random() - 0.5) * 2, (random() - 0.5) * 3, 2 + random() * 2];
    const there = move(motion, [x, y, z]);
    x1.set([x / z + blur(), y / z + blur()], k * 2);
    x2.set([there[0] / there[2] + blur(), there[1] / there[2] + blur()], k * 2);
    if (k % 10 < wrong) x2.set([random() - 0.5, random() - 0.5], k * 2);
    else right.add(k);
  }
  return { a, b, x1, x2, focal: FOCAL, right };
}

it('keeps nearly all the matches that belong, whatever the lot falls on', () => {
  for (const wrong of [0, 3, 5]) {
    for (let b = 1; b <= 5; b++) {
      const { right, ...both } = pair(0, b, wrong);
      const found = [...checkPair(both)!];
      expect(found.filter((k) => right.has(k)).length).toBeGreaterThan(right.size * 0.96);
      expect(found.filter((k) => !right.has(k)).length).toBeLessThan(12); // Some are right by chance.
    }
  }
});

it('finds nothing where no motion explains the matches', () => {
  const found = checkPair(pair(0, 1, 10));
  expect(found?.length ?? 0).toBeLessThan(60);
});
