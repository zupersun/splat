import { expect, test } from 'vitest';
import type { Outline } from '../cutout/outliner';
import { Lights } from './lights';
import type { Quaternion } from './motion';
import type { Seen } from './rests';

const [WIDTH, HEIGHT] = [96, 128];

/** A ball, which looks the same from everywhere. */
function ball(x = 0.5, radius = 24): Outline {
  const mask = new Uint8Array(WIDTH * HEIGHT);
  mask.forEach((_, i) => { mask[i] = Math.hypot((i % WIDTH) + 0.5 - x * WIDTH, Math.floor(i / WIDTH) + 0.5 - HEIGHT / 2) < radius ? 255 : 0; });
  return { mask, width: WIDTH, height: HEIGHT } as Outline;
}

/** Looks level at the ball from this side, clockwise in degrees. */
function lookFrom(side: number): Quaternion {
  const [yaw, pitch] = [(-side * Math.PI) / 360, Math.PI / 4];
  return [Math.sin(pitch) * Math.cos(yaw), Math.sin(pitch) * Math.sin(yaw), Math.cos(pitch) * Math.sin(yaw), Math.cos(pitch) * Math.cos(yaw)];
}

type Filmed = Seen & { isUseful: boolean };
const seen = (picture: number, side: number, more: Partial<Filmed> = {}): Filmed => ({ picture, now: picture * 500, state: 'clear', side, heading: side, down: 0, lay: 0, rest: 0, isUseful: true, ...more });

/** Films the ball from these sides, and then points the phone at it from the last one. */
function film(sides: number[], more: Partial<Filmed> = {}, hasSensor = true) {
  const lights = new Lights();
  const all = sides.map((side, i) => seen(i, side, more));
  sides.forEach((side, i) => lights.outlined(i, ball(), hasSensor ? lookFrom(side) : undefined));
  lights.sort(all);
  while (lights.catchUp());
  const last = hasSensor ? lookFrom(sides.at(-1)!) : undefined;
  lights.found(ball(), last);
  return { lights, all, last };
}
const SIDES = [0, 12, 24, 36, 48];

test('what was filmed is lit, where the object is', () => {
  const { lights, last } = film(SIDES);
  const shown = lights.now(last)!;
  expect(shown.spots.length).toBeGreaterThan(25);
  for (const { x, y } of shown.spots) expect(Math.hypot((x - 0.5) * WIDTH, (y - 0.5) * HEIGHT)).toBeLessThan(27);
});

test('the dots go along with the object in the picture', () => {
  const { lights, last } = film(SIDES);
  const middle = () => lights.now(last)!.spots.reduce((sum, { x }, _, all) => sum + x / all.length, 0);
  const before = middle();
  lights.drifted({ dx: 0.1, dy: 0 });
  expect(middle() - before).toBeCloseTo(0.1, 1);
});

test('they are out while the object cannot be seen', () => {
  const { lights, last } = film(SIDES);
  lights.drifted(null);
  expect(lights.now(last)).toBeNull();
  lights.found(ball(), last);
  expect(lights.now(last)).not.toBeNull();
});

test('they are out while a hand turns it, and what was filmed then does not count', () => {
  const { lights, all, last } = film(SIDES);
  lights.sort(all.with(4, seen(4, 48, { state: 'touched', isUseful: false })));
  while (lights.catchUp());
  expect(lights.now(last)).toBeNull();
});

test('laid down another way, nothing is lit yet', () => {
  const { lights, all } = film(SIDES);
  lights.outlined(5, ball(), lookFrom(48));
  lights.sort([...all, seen(5, 48, { lay: 1, rest: 1, isUseful: false })]);
  while (lights.catchUp());
  lights.found(ball(), lookFrom(48));
  expect(lights.now(lookFrom(48))!.spots).toHaveLength(0);
});

test('what the build cannot use is not lit', () => {
  const { lights, last } = film(SIDES, { isUseful: false });
  expect(lights.now(last)!.spots).toHaveLength(0);
});

test('something else in its place is not covered with dots', () => {
  const { lights, last } = film(SIDES);
  const bar = ball();
  bar.mask!.forEach((_, i) => { if (Math.abs(Math.floor(i / WIDTH) - HEIGHT / 2) > 4) bar.mask![i] = 0; });
  lights.found(bar, last);
  expect(lights.now(last)).toBeNull();
});

test('it works without a motion sensor', () => {
  const { lights } = film(SIDES, { down: 30 }, false);
  expect(lights.now(undefined)!.spots.length).toBeGreaterThan(25);
});

test('nothing is shown before anything is known', () => {
  const lights = new Lights();
  lights.found(ball(), lookFrom(0));
  expect(lights.now(lookFrom(0))).toBeNull();
});
