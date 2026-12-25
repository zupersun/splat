import { expect, it } from 'vitest';
import { HandWatch, handsNear, lookAround } from './hands';

const [width, height] = [60, 100];
type Colour = [number, number, number];
const DESK: Colour = [165, 135, 105];
const SKIN: Colour = [205, 150, 135];
const CUBE: Colour = [230, 80, 30];

/** A picture with rectangles painted on a desk, the first one being the object. */
function picture(...painted: [Colour, number, number, number, number][]) {
  const rgba = new Uint8ClampedArray(width * height * 4);
  const mask = new Uint8Array(width * height);
  const paint = ([colour, left, top, right, bottom]: (typeof painted)[number], isObject: boolean) => {
    for (let y = top; y < bottom; y++) {
      for (let x = left; x < right; x++) {
        rgba.set([...colour, 255], (y * width + x) * 4);
        mask[y * width + x] = isObject ? 255 : 0;
      }
    }
  };
  paint([DESK, 0, 0, width, height], false);
  painted.forEach((part, i) => paint(part, i === 0));
  return lookAround(rgba, mask, width, height);
}
const cube: [Colour, number, number, number, number] = [CUBE, 20, 40, 40, 60];
const plain = picture(cube);

it('notices an arm that reaches the object', () => {
  const arm = picture(cube, [SKIN, 38, 45, 60, 55]);
  expect(handsNear([plain, plain, arm, plain])).toEqual([false, false, true, false]);
});

it('ignores a hand that is not touching', () => {
  const away = picture(cube, [SKIN, 50, 10, 60, 30]);
  expect(handsNear([plain, away, plain])).toEqual([false, false, false]);
});

it('ignores the glow of a red object on the desk', () => {
  const glow = picture(cube, [SKIN, 40, 50, 46, 60]);
  expect(handsNear([plain, glow, plain])).toEqual([false, false, false]);
});

it('ignores a desk that is as warm as skin, because it is there all the time', () => {
  const warm = picture(cube, [SKIN, 0, 60, 60, 100], [SKIN, 40, 0, 60, 60], [SKIN, 0, 0, 20, 60], [SKIN, 20, 0, 40, 40]);
  expect(handsNear([warm, warm, warm])).toEqual([false, false, false]);
});

it('says nothing about pictures without the object', () => {
  expect(handsNear([null, plain, null])).toEqual([false, false, false]);
});

it('tells the same while filming, from the pictures so far', () => {
  const warm = picture(cube, [SKIN, 0, 60, 60, 100], [SKIN, 40, 0, 60, 60], [SKIN, 0, 0, 20, 60], [SKIN, 20, 0, 40, 40]);
  const told = (pictures: ReturnType<typeof lookAround>[]) => { const watch = new HandWatch(); return pictures.map((p) => watch.add(p)); };
  expect(told([plain, picture(cube, [SKIN, 38, 45, 60, 55]), null, plain])).toEqual([false, true, false, false]);
  expect(told([warm, warm])).toEqual([false, false]);
});
