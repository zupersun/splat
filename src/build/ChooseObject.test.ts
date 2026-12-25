import { expect, it } from 'vitest';
import { placeOf } from './ChooseObject';

/** A tall picture in the middle of a button as wide as the page. */
const tap = (clientX: number, clientY: number, detail = 1) => {
  const canvas = { getBoundingClientRect: () => ({ left: 100, top: 50, width: 200, height: 400 }) };
  return { detail, clientX, clientY, currentTarget: { querySelector: () => canvas } } as never;
};

it('measures from the picture, not from the button around it', () => {
  expect(placeOf(tap(100, 50))).toEqual({ x: 0, y: 0 });
  expect(placeOf(tap(150, 350))).toEqual({ x: 0.25, y: 0.75 });
});

it('ignores taps beside the picture', () => {
  expect(placeOf(tap(60, 100))).toBeNull();
  expect(placeOf(tap(150, 451))).toBeNull();
});

it('takes the middle when there was no finger', () => {
  expect(placeOf(tap(0, 0, 0))).toEqual({ x: 0.5, y: 0.5 });
});
