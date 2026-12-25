import { expect, it } from 'vitest';
import { compareEdges, edgePlaces, summariseEdges } from './page/edges.js';

const HALF = [0.03, 0.03, 0.03], SIZE = 400;
/** Looks at the front of the box from 30 cm away, so that a millimetre is 5 pixels. */
const VIEW = { R: [1, 0, 0, 0, -1, 0, 0, 0, -1], t: [0, 0, 0.33], f: 1500, cx: SIZE / 2, cy: SIZE / 2, width: SIZE, height: SIZE };
/** The front of the box, red on black, `by` pixels to the right of where it is, and tinted. */
function picture(by = 0, colour = [0.8, 0.1, 0.1]) {
  const rgb = new Float32Array(SIZE * SIZE * 3), alpha = new Float32Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    if (Math.abs(x + 0.5 - by - SIZE / 2) > 150 || Math.abs(y + 0.5 - SIZE / 2) > 150) continue;
    alpha[y * SIZE + x] = 1;
    rgb.set(colour, (y * SIZE + x) * 3);
  }
  return { rgb, alpha };
}
const PLACES = edgePlaces('box', HALF);
const against = (result, gain = [1, 1, 1]) => summariseEdges([compareEdges(PLACES, VIEW, picture(), result, gain)]);

it('knows the edges of a box and a can, and of nothing else', () => {
  expect(PLACES.every(({ at }) => at.filter((v, k) => Math.abs(Math.abs(v) - HALF[k]) < 1e-9).length === 2)).toBe(true);
  expect(edgePlaces('can', [0.03, 0.05, 0.03]).every(({ at }) => Math.abs(Math.hypot(at[0], at[2]) - 0.03) < 1e-9 && Math.abs(at[1]) === 0.05)).toBe(true);
  expect(edgePlaces('teapot', HALF)).toBeNull();
});

it('finds nothing wrong with the truth itself', () => {
  expect(against(picture())).toMatchObject({ colour: 0, off: 0, far: 0 });
});

it('tells in millimetres how far an edge lies off', () => {
  // Only the upright edges move, so half of them stay where they are.
  const { off, far, colour } = against(picture(5));
  expect(far).toBeCloseTo(1, 1);
  expect(off).toBeCloseTo(0.5, 1);
  expect(colour).toBeGreaterThan(20);
});

it('tells a wrong colour from a wrong place', () => {
  const { off, colour } = against(picture(0, [0.9, 0.5, 0.5]));
  expect(off).toBeLessThan(0.1);
  expect(colour).toBeGreaterThan(20);
});
