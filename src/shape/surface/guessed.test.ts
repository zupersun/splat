import { expect, it } from 'vitest';
import type { DepthMap } from './depth';
import { distanceToOutline, type Grid } from '../grid';
import { betterGuesses, guessFor, linedUp, type WindowGuess } from './guessed';
import { backing } from './backing';
import { viewOf, type View } from '../shot';
import { ring, shoot, trueDepths } from '../testBox';
import type { Vec3 } from '../vec';

const HALF: Vec3 = [0.5, 0.3, 0.2];
const REACH = 0.7;
const maps = trueDepths(HALF, [...ring(12, 0.6), ...ring(8, 2, 10)].map((camera, i) => viewOf(shoot(HALF, camera, camera, i), 96)));
const views = maps.map((m) => m.view);
const edges = views.map(distanceToOutline);
const place = { centre: [0, 0, 0] as Vec3, reach: REACH, up: [0, 1, 0] as Vec3, floor: null } as unknown as Parameters<typeof betterGuesses>[3];
const side = 48;
const grid: Grid = { side, cell: 2 / side, origin: [-1, -1, -1], allowed: new Uint8Array(side ** 3).fill(1) } as Grid;
const box = Float32Array.from({ length: side ** 3 }, (_, i) => {
  const at = [i % side, Math.floor(i / side) % side, Math.floor(i / side ** 2)].map((v) => Math.abs(-1 + (v + 0.5) * grid.cell));
  return Math.max(...at.map((v, k) => v - HALF[k]));
});
const lensOf = (view: View) => view.camera.f / view.size;
/** Right up to a factor, as the model guesses. */
const guesses = maps.map(({ depth, view }, i) => ({ depth: depth.map((d) => d * (3 + i)), lens: lensOf(view) }));
/** The largest difference well inside the outlines, in reaches. */
const off = (depths: Float32Array[]) => Math.max(...depths.map((depth, i) => {
  const differ = [...depth].flatMap((d, q) => (edges[i][q] < -3 && maps[i].depth[q] ? Math.abs(d - maps[i].depth[q]) / REACH : []));
  return differ.sort((a, b) => a - b)[Math.floor(differ.length * 0.9)];
}));

it('finds the factor by the shape so far', () => {
  expect(off(linedUp(guesses, views, edges, box, grid, REACH))).toBeLessThan(0.03);
});

it('allows for a lens that was guessed wrongly', () => {
  // With a lens 1.4 times as long, the model sees the same relief from 1.4 times as far.
  const middle = 3;
  const wrong = maps.map(({ depth, view }) => ({ depth: depth.map((d) => (d ? d + 0.4 * middle : 0)), lens: 1.4 * lensOf(view) }));
  expect(off(linedUp(wrong, views, edges, box, grid, REACH))).toBeLessThan(0.03);
});

it('leaves out a guess that does not fit, and one that is missing', () => {
  const bad = { ...guesses[0], depth: guesses[0].depth.map((d, q) => (d ? d * (1 + 0.5 * Math.sin(q / 5)) : 0)) };
  const [first, second, third] = linedUp([bad, null, ...guesses.slice(2)], views, edges, box, grid, REACH);
  expect(first.every((d) => !d)).toBe(true);
  expect(second.every((d) => !d)).toBe(true);
  expect(third.some((d) => d > 0)).toBe(true);
});

it('takes guesses only where they agree about as well as what was measured', () => {
  const wavy = (by: number): DepthMap[] => maps.map((m, i) => ({ ...m, depth: m.depth.map((d, q) => (d ? d + by * Math.sin(i * 2.4 + q / 400) : 0)) }));
  expect(betterGuesses({ guesses }, wavy(0.08), edges, place)).toBe(guesses);
  const poor = wavy(0.08).map(({ depth, view }) => ({ depth, lens: lensOf(view) }));
  expect(betterGuesses({ guesses: poor }, maps, edges, place)).toBeNull();
});

it('does not hang everything on a few guesses', () => {
  expect(betterGuesses({ guesses: guesses.map((guess, i) => (i < 5 ? guess : null)) }, maps, edges, place)).toBeNull();
});

it('trusts a spot as far as other pictures back it', () => {
  const right = maps.map((m) => m.depth);
  const dented = right.map((depth, i) => (i === 3 ? depth.map((d) => (d ? d + 0.12 * REACH : 0)) : depth));
  const middle = (all: Float32Array[], i: number) => {
    const inside = [...all[i]].filter((_, q) => edges[i][q] < -6 && right[i][q]);
    return inside.sort((a, b) => a - b)[inside.length >> 1];
  };
  expect(middle(backing(right, views, REACH), 3)).toBeGreaterThan(0.9);
  expect(middle(backing(dented, views, REACH), 3)).toBeLessThan(0.1);
});

it('finds the same spot in a guess about the whole window, whatever the lens bends', () => {
  const [width, height, focal] = [540, 960, 760];
  const lens = { k1: 0.12, k2: 0 };
  // The guess says where in the picture it is, so that it can be read off.
  const window = { x: 0.2, y: 0.5, size: 0.5 };
  const size = 100;
  const depth = Float32Array.from({ length: size * size }, (_, q) => 1 + window.x + (((q % size) + 0.5) / size) * window.size);
  const guess: WindowGuess = { depth, lens: 2, size, window };
  const view = { size: 64, camera: { f: 180, cx: 20, cy: 30 } } as unknown as View;
  const found = guessFor(view, guess, focal, width, height, lens);
  const [x, y] = [40, 22];
  const [nx, ny] = [(x + 0.5 - 20) / 180, (y + 0.5 - 30) / 180];
  const bent = nx * (1 + lens.k1 * (nx * nx + ny * ny));
  expect(found.depth[y * 64 + x]).toBeCloseTo(1 + 0.5 + (bent * focal) / width, 3);
  // Both say the same angle: half the window, and as many pixels of the view.
  expect(found.lens * 64 / 180).toBeCloseTo((2 * window.size * width) / focal, 6);
});
