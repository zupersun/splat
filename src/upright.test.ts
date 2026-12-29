import { afterEach, expect, it, vi } from 'vitest';
import { turnedBack, turnedPlace, turnedRect, within } from './upright';

/** An iPhone on its side, 800 wide and 400 high. */
const page = { left: 0, top: 0, width: 800, height: 400 };
afterEach(() => vi.unstubAllGlobals());

const held = (orientation: number, matches: boolean) => {
  vi.stubGlobal('orientation', orientation);
  vi.stubGlobal('matchMedia', () => ({ matches }));
};

it('turns the page back by as much as the phone was turned', () => {
  held(90, true);
  expect(turnedBack()).toBe(90);
  held(-90, true);
  expect(turnedBack()).toBe(270);
});

it('leaves an upright phone, a tablet and a wide window as they are', () => {
  held(0, true);
  expect(turnedBack()).toBe(0);
  held(90, false);
  expect(turnedBack()).toBe(0);
});

it('finds a tap where the upright phone would have it', () => {
  // Turned anticlockwise, the phone's top is on the left, and its left side is at the bottom.
  expect(turnedPlace(0, 400, page, 90)).toEqual({ x: 0, y: 0 });
  expect(turnedPlace(200, 100, page, 90)).toEqual({ x: 300, y: 200 });
  // Turned clockwise, the top is on the right, and the left side is above.
  expect(turnedPlace(800, 0, page, 270)).toEqual({ x: 0, y: 0 });
  expect(turnedPlace(200, 100, page, 270)).toEqual({ x: 100, y: 600 });
});

it('finds a box there too', () => {
  expect(turnedRect({ left: 600, top: 0, width: 200, height: 400 }, page, 90)).toEqual({ left: 0, top: 600, width: 400, height: 200 });
  expect(turnedRect({ left: 0, top: 0, width: 200, height: 400 }, page, 270)).toEqual({ left: 0, top: 600, width: 400, height: 200 });
});

it('shows a kept picture upright when Safari turned the camera with the page', () => {
  expect(within(90, 90)).toBe(0);
  expect(within(270, 270)).toBe(0);
  expect(within(0, 90)).toBe(270);
  expect(within(90, 0)).toBe(90);
});
