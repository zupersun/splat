import { expect, it } from 'vitest';
import { FITS, halfHeight } from '../../src/viewer/framing';
import css from './shared.css?raw';

it('shows the picture at the same size as the viewer shows the object', () => {
  const [, factor] = /min\(100dvh, ([\d.]+)vw\)/.exec(css)!;
  const phone = 390 / 844;
  // Both are how much of the studio fits, for the picture and for the width of the screen.
  expect(Number(factor) / 100).toBeCloseTo(halfHeight(1) / (halfHeight(phone) * phone), 3);
  // On a wide screen both go by the height.
  expect(halfHeight(1)).toBe(halfHeight(1.6));
  expect([...css.matchAll(/\.fit-(\d) \{ --fit: ([\d.]+)/g)].map(([, step, fit]) => [Number(step), Number(fit)])).toEqual([...FITS.entries()]);
});
