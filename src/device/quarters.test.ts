import { expect, it } from 'vitest';
import { GRID } from '../cutout/masks';
import { back, turnBox, turnMask, turnPoint, type Turned } from './quarters';

const near = ({ x, y }: { x: number; y: number }) => ({ x: expect.closeTo(x), y: expect.closeTo(y) });

it('turns places clockwise, and back', () => {
  // The upper left corner goes to the upper right.
  expect(turnPoint({ x: 0.1, y: 0.2 }, 90)).toEqual(near({ x: 0.8, y: 0.1 }));
  for (const by of [0, 90, 180, 270] as Turned[]) expect(turnPoint(turnPoint({ x: 0.1, y: 0.2 }, by), back(by))).toEqual(near({ x: 0.1, y: 0.2 }));
  expect(turnBox({ left: 0.1, top: 0.2, right: 0.4, bottom: 0.3 }, 90)).toEqual({ left: expect.closeTo(0.7), top: expect.closeTo(0.1), right: expect.closeTo(0.8), bottom: expect.closeTo(0.4) });
});

it('turns outlines the same way as places', () => {
  const mask = new Uint8Array(GRID * GRID);
  const [x, y] = [20, 70];
  mask[y * GRID + x] = 255;
  for (const by of [0, 90, 180, 270] as Turned[]) {
    const at = turnMask(mask, by).indexOf(255);
    expect({ x: ((at % GRID) + 0.5) / GRID, y: (Math.floor(at / GRID) + 0.5) / GRID }).toEqual(near(turnPoint({ x: (x + 0.5) / GRID, y: (y + 0.5) / GRID }, by)));
    expect(turnMask(turnMask(mask, by), back(by))).toEqual(mask);
  }
});
