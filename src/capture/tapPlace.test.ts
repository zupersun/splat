import { expect, it } from 'vitest';
import { tapPlace } from './tapPlace';

const camera = { width: 1080, height: 1920, turned: 0, fills: true } as const;
const screen = { left: 0, top: 0, width: 400, height: 800 };

it('finds the middle', () => {
  expect(tapPlace(200, 400, screen, camera)).toEqual({ x: 0.5, y: 0.5 });
});

it('accounts for the sides of the picture that do not fit on the screen', () => {
  // Shown 450 wide, so 25 of it is hidden on each side.
  const { x, y } = tapPlace(0, 200, screen, camera);
  expect(x).toBeCloseTo(25 / 450);
  expect(y).toBeCloseTo(0.25);
});

it('accounts for where the video is on the page', () => {
  expect(tapPlace(300, 500, { ...screen, left: 100, top: 100 }, camera)).toEqual({ x: 0.5, y: 0.5 });
});

it('finds the place in the kept picture when the phone is held sideways', () => {
  // The screen is 800 wide, and the picture is shown turned anticlockwise, with 25 hidden above and below.
  const wide = { left: 0, top: 0, width: 800, height: 400 };
  const { x, y } = tapPlace(200, 0, wide, { ...camera, turned: 90 });
  expect(x).toBeCloseTo(1 - 25 / 450);
  expect(y).toBeCloseTo(0.25);
  // A still from before the phone was turned is shown whole: 225 wide, in the middle.
  expect(tapPlace(400 + 225 / 4, 100, wide, { ...camera, fills: false })).toEqual({ x: 0.75, y: 0.25 });
});
