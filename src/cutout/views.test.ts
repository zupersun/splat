import { expect, it } from 'vitest';
import { GRID } from './masks';
import { boxIn, cutOff, notOnTheEdge, onPictureEdge, paste, pointIn, reachesRim, regionOf, viewAround } from './views';

const picture = { width: 1080, height: 1920 };

it('centres a view on the object and keeps it inside the picture', () => {
  expect(viewAround({ left: 400, top: 900, right: 600, bottom: 1100 }, 600, picture)).toEqual({ x: 200, y: 700, size: 600 });
  expect(viewAround({ left: 0, top: 1800, right: 100, bottom: 1920 }, 600, picture)).toEqual({ x: 0, y: 1320, size: 600 });
});

it('lets a view wider than the picture reach past both sides', () => {
  expect(viewAround({ left: 100, top: 500, right: 900, bottom: 1300 }, 1480, picture)).toEqual({ x: -200, y: 160, size: 1480 });
});

it('never looks at more than the whole picture', () => {
  expect(viewAround({ left: 0, top: 0, right: 1080, bottom: 1920 }, 5000, picture)).toEqual({ x: -420, y: 0, size: 1920 });
});

it('goes from a view to the picture and back', () => {
  const view = { x: 200, y: 700, size: 600 };
  const box = { left: 0.25, top: 0.5, right: 0.75, bottom: 1 };
  expect(regionOf(box, view)).toEqual({ left: 350, top: 1000, right: 650, bottom: 1300 });
  expect(boxIn(regionOf(box, view), view)).toEqual(box);
  expect(boxIn({ left: 0, top: 0, right: 500, bottom: 1000 }, view)).toEqual({ left: 0, top: 0, right: 0.5, bottom: 0.5 });
});

it('notices when the view cuts the object off, but not when the picture itself does', () => {
  const mask = new Uint8Array(GRID * GRID);
  for (let y = 100; y < 150; y++) mask.fill(255, y * GRID, y * GRID + 40); // Touches the left edge.
  expect(cutOff(mask, { x: 200, y: 700, size: 600 }, picture)).toBe(true);
  expect(cutOff(mask, { x: 0, y: 700, size: 600 }, picture)).toBe(false);
});

it('puts a view back in its place in the whole picture', () => {
  const mask = new Uint8Array(GRID * GRID).fill(255);
  const whole = paste(mask, { x: 540, y: 960, size: 540 }, picture, 108, 192);
  expect(whole[0]).toBe(0);
  expect(whole[100 * 108 + 60]).toBe(255);
  expect(whole[100 * 108 + 50]).toBe(0);
  expect(whole[180 * 108 + 60]).toBe(0);
});

it.each([[0, 0.5], [1, 0.5], [0.5, 0], [0.5, 1], [1, 1]])('can look for an object that was tapped on the very edge of the picture: %f, %f', (x, y) => {
  const picture = { width: 1080, height: 1920 };
  const tap = notOnTheEdge({ x, y });
  const at = { x: tap.x * picture.width, y: tap.y * picture.height };
  for (const side of [1080, 1920]) {
    const view = viewAround({ left: at.x, top: at.y, right: at.x, bottom: at.y }, side, picture);
    expect(pointIn(at, view)).not.toBeNull();
  }
});

it('notices that a straw runs out of the view, though only a pixel or two touch its rim', () => {
  const view = { x: 0, y: 324, size: 1080 };
  const straw = { left: 0.4, top: 1 / GRID, right: 0.42, bottom: 0.8 };
  expect(reachesRim(straw, view, picture)).toBe(true);
  expect(reachesRim(straw, { ...view, y: 0 }, picture)).toBe(false);
  expect(reachesRim({ ...straw, top: 0.1 }, view, picture)).toBe(false);
});

it('tells how much of the object lies on the edge of the picture, wherever the view is', () => {
  const mask = new Uint8Array(GRID * GRID);
  for (let y = 100; y < 150; y++) mask.fill(255, y * GRID, y * GRID + 64);
  expect(onPictureEdge(mask, { x: 0, y: 500, size: 1080 }, picture)).toBe(50);
  expect(onPictureEdge(mask, { x: 100, y: 500, size: 540 }, picture)).toBe(0);
  // Here the picture begins a quarter into the view.
  expect(onPictureEdge(mask, { x: -200, y: 0, size: 1920 }, picture)).toBe(50);
  expect(onPictureEdge(mask, { x: -840, y: 0, size: 1920 }, picture)).toBe(0);
});
