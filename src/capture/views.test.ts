import { expect, it } from 'vitest';
import { orientationToQuaternion } from './motion';
import { isKnownView } from './views';

/** Held looking down a little, after going this many degrees around. */
const at = (around: number, tilt = 60) => orientationToQuaternion(around, tilt, 0);
const once = Array.from({ length: 45 }, (_, i) => at(i * 8));

it('knows a view from close to where a picture was taken', () => {
  expect(isKnownView(at(3), [at(0)])).toBe(true);
  expect(isKnownView(at(12), [at(0)])).toBe(false);
});

it('knows it again after a walk around', () => {
  expect(isKnownView(at(361), once)).toBe(true);
});

it('counts a view from further above as another', () => {
  expect(isKnownView(at(0, 40), once)).toBe(false);
});

it('never knows one without a motion sensor', () => {
  expect(isKnownView(undefined, [undefined, at(0)])).toBe(false);
  expect(isKnownView(at(0), [undefined])).toBe(false);
});
