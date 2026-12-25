import { expect, it } from 'vitest';
import { tapPlace } from './tapPlace';

const screen = { left: 0, top: 0, width: 400, height: 800 };

it('finds the middle', () => {
  expect(tapPlace(200, 400, screen, 1080, 1920)).toEqual({ x: 0.5, y: 0.5 });
});

it('accounts for the sides of the picture that do not fit on the screen', () => {
  // Shown 450 wide, so 25 of it is hidden on each side.
  const { x, y } = tapPlace(0, 200, screen, 1080, 1920);
  expect(x).toBeCloseTo(25 / 450);
  expect(y).toBeCloseTo(0.25);
});

it('accounts for where the video is on the page', () => {
  expect(tapPlace(300, 500, { ...screen, left: 100, top: 100 }, 1080, 1920)).toEqual({ x: 0.5, y: 0.5 });
});
