import { expect, it } from 'vitest';
import { GRID, areaOf, boxAround, edgeShare, fromRgba, partArea, sharedArea, spreadPoints, thicker, tidy, WHOLE } from './masks';

/** A view with the given rectangles filled, in grid pixels: left, top, right, bottom. */
function drawn(...rectangles: [number, number, number, number][]): Uint8Array {
  const mask = new Uint8Array(GRID * GRID);
  for (const [left, top, right, bottom] of rectangles) {
    for (let y = top; y < bottom; y++) mask.fill(255, y * GRID + left, y * GRID + right);
  }
  return mask;
}

it('shrinks the picture the model draws and keeps half-covered pixels grey', () => {
  const side = GRID * 2;
  const rgba = new Uint8ClampedArray(side * side * 4);
  for (const pixel of [0, 1, side, side + 1, 2]) rgba[pixel * 4] = 255;
  const mask = fromRgba(rgba, side);
  expect([mask[0], mask[1], mask[2]]).toEqual([255, 64, 0]);
});

it('measures size, box and overlap', () => {
  const mask = drawn([64, 32, 128, 96]);
  expect(areaOf(mask)).toBeCloseTo((64 * 64) / (GRID * GRID));
  expect(boxAround(mask)).toEqual({ left: 0.25, top: 0.125, right: 0.5, bottom: 0.375 });
  expect(boxAround(drawn())).toBeNull();
  expect(sharedArea(mask, drawn([96, 32, 160, 96]))).toBeCloseTo(areaOf(mask) / 2);
});

it('tells how much of the view edge is covered', () => {
  expect(edgeShare(drawn([10, 10, 50, 50]), WHOLE)).toBe(0);
  expect(edgeShare(drawn([0, 0, GRID, 1]), WHOLE)).toBeCloseTo(0.25, 1);
  // A tall picture fills only the middle of a square view. A table reaches its edges, not the view's.
  expect(edgeShare(drawn([60, 128, 196, 256]), { left: 60 / GRID, top: 0, right: 196 / GRID, bottom: 1 })).toBeGreaterThan(0.4);
});

it('spreads points far apart, and never puts them on the rim', () => {
  const points = spreadPoints(drawn([20, 100, 230, 140]), { x: 0.5, y: 0.47 }, 3);
  expect(points).toHaveLength(3);
  const xs = points.map((p) => p.x * GRID).sort((a, b) => a - b);
  expect(xs[0]).toBeGreaterThan(22);
  expect(xs[0]).toBeLessThan(40);
  expect(xs[2]).toBeGreaterThan(210);
  expect(xs[2]).toBeLessThan(228);
});

it('removes specks and fills pinholes, but keeps a handle open and a separate large part', () => {
  const mask = drawn([50, 50, 150, 150], [170, 50, 200, 150], [10, 10, 13, 13]);
  mask[100 * GRID + 100] = 0; // a pinhole
  for (let y = 80; y < 110; y++) mask.fill(0, y * GRID + 60, y * GRID + 80); // a handle
  const clean = tidy(mask, GRID);
  expect(clean[11 * GRID + 11]).toBe(0);
  expect(clean[100 * GRID + 100]).toBe(255);
  expect(clean[90 * GRID + 70]).toBe(0);
  expect(clean[100 * GRID + 180]).toBe(255);
});

it('measures the part that a point is on', () => {
  const mask = new Uint8Array(GRID * GRID);
  for (let y = 100; y < 110; y++) { mask.fill(255, y * GRID + 100, y * GRID + 110); mask.fill(255, y * GRID + 150, y * GRID + 155); }
  expect(partArea(mask, { x: 105 / GRID, y: 105 / GRID }) * GRID ** 2).toBeCloseTo(100);
  expect(partArea(mask, { x: 0.1, y: 0.1 })).toBe(0);
});

it('makes an outline thicker all around, also at the edge of the picture', () => {
  const wide = thicker(drawn([0, 100, 3, 200]), GRID, 1);
  expect(boxAround(wide)).toEqual({ left: 0, top: 99 / GRID, right: 4 / GRID, bottom: 201 / GRID });
  expect(wide[150 * GRID + GRID - 1]).toBe(0);
});
