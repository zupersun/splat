import { expect, test, vi } from 'vitest';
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

/** What the camera sees of a ball with print, at this place. */
function printed(x = 0.5) {
  const data = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
  for (let i = 0; i < WIDTH * HEIGHT; i++) data.fill(120 + 60 * Math.sin(((i % WIDTH) - x * WIDTH) * 0.6) * Math.cos(Math.floor(i / WIDTH) * 0.5), i * 4, i * 4 + 3);
  return { data, width: WIDTH, height: HEIGHT };
}
const places = (lights: Lights, turn: Quaternion | undefined, time: number) => new Map(lights.now(turn, time)!.spots.map(({ id, x, y }) => [id, { x: x * WIDTH, y: y * HEIGHT }]));
/** The furthest that a dot went, in pixels. */
const most = (from: ReturnType<typeof places>, to: ReturnType<typeof places>, dx = 0) => Math.max(...[...from].filter(([id]) => to.has(id)).map(([id, { x, y }]) => Math.hypot(to.get(id)!.x - x - dx, to.get(id)!.y - y)));

test('a dot stays on its spot when the next outline is a little beside the last one', () => {
  const { lights, last } = film(SIDES);
  const seen = { picture: printed(), turn: last, time: 0 };
  lights.drifted({ dx: 0, dy: 0 }, seen);
  const before = places(lights, last, 0);
  lights.found(ball(0.53), last);
  lights.drifted({ dx: 0, dy: 0 }, seen);
  expect(most(before, places(lights, last, 0))).toBeLessThan(0.01);
  lights.drifted({ dx: 0, dy: 0 }, { picture: printed(), turn: last, time: 60 });
  expect(most(before, places(lights, last, 60))).toBeLessThan(0.3);
});

test('between two looks the dots go on as fast as before, and not for long', () => {
  const { lights, last } = film(SIDES);
  for (const [time, x] of [[0, 0.5], [60, 0.52], [120, 0.54]]) lights.drifted({ dx: x - 0.5, dy: 0 }, { picture: printed(x), turn: last, time });
  const at = (time: number) => places(lights, last, time);
  expect(most(at(120), at(150), 0.01 * WIDTH)).toBeLessThan(0.3);
  expect(most(at(400), at(5000))).toBe(0);
});

test('after a sudden move they do not go on', () => {
  const { lights, last } = film(SIDES);
  for (const [time, x] of [[0, 0.5], [60, 0.5], [120, 0.56]]) lights.drifted({ dx: x - 0.5, dy: 0 }, { picture: printed(x), turn: last, time });
  expect(most(places(lights, last, 120), places(lights, last, 170))).toBeLessThan(0.3);
});

test('found again after they were out, they are where the outline is', () => {
  const { lights, last } = film(SIDES);
  lights.drifted({ dx: 0, dy: 0 }, { picture: printed(), turn: last, time: 0 });
  lights.drifted(null, { picture: { ...printed(), data: new Uint8ClampedArray(WIDTH * HEIGHT * 4) }, turn: last, time: 60 });
  expect(lights.now(last, 60)).toBeNull();
  lights.found(ball(0.6), last);
  lights.drifted({ dx: 0, dy: 0 }, { picture: printed(0.6), turn: last, time: 300 });
  const shown = [...places(lights, last, 300).values()];
  expect(Math.max(...shown.map(({ x, y }) => Math.hypot(x - 0.6 * WIDTH, y - HEIGHT / 2)))).toBeLessThan(27);
});

/** The furthest from the middle of a ball that is here, in pixels. */
const furthest = (lights: Lights, turn: Quaternion | undefined, time: number, x: number) => Math.max(...[...places(lights, turn, time).values()].map((dot) => Math.hypot(dot.x - x * WIDTH, dot.y - HEIGHT / 2)));

test('dots that an outline has beside the object go out, and come on where they belong', () => {
  const { lights, last } = film(SIDES);
  const look = (time: number) => {
    const glance = { picture: printed(), turn: last, time };
    lights.drifted({ dx: 0, dy: 0 }, glance);
    return glance.picture;
  };
  look(0);
  const all = places(lights, last, 400).size;
  expect(furthest(lights, last, 400, 0.45)).toBeGreaterThan(27);
  lights.found(ball(0.45), last, look(400));
  look(460);
  expect(furthest(lights, last, 460, 0.45)).toBeLessThan(26);
  const fewer = places(lights, last, 460).size;
  expect(fewer).toBeLessThan(all);
  lights.found(ball(0.45), last, look(800));
  look(860);
  expect(furthest(lights, last, 860, 0.45)).toBeLessThan(26);
  expect(places(lights, last, 860).size).toBeGreaterThan(fewer);
});

test('after they were lost they go out before they come on in another place', () => {
  const { lights, last } = film(SIDES);
  lights.drifted({ dx: 0, dy: 0 }, { picture: printed(), turn: last, time: 0 });
  expect(lights.now(last, 400)).not.toBeNull();
  // By its colours it is somewhere else, but it looks different there.
  const other = printed();
  other.data.forEach((_, i) => { other.data[i] = (i * 7919) % 256; });
  lights.drifted({ dx: 0.05, dy: 0 }, { picture: other, turn: last, time: 460 });
  expect(lights.now(last, 460)).toBeNull();
  expect(lights.now(last, 600)).toBeNull();
  expect(lights.now(last, 700)).not.toBeNull();
});

test('on a slow phone it soon stops looking at the picture, and the dots go by outline and colours', () => {
  const { lights, last } = film(SIDES);
  let [clock, reads] = [0, 0];
  const now = vi.spyOn(performance, 'now').mockImplementation(() => (clock += 30));
  /** Counts who reads the picture. */
  const look = (time: number, x: number) => {
    const { data, width, height } = printed(x);
    lights.drifted({ dx: x - 0.5, dy: 0 }, { picture: { get data() { reads++; return data; }, width, height }, turn: last, time });
  };
  for (let time = 0; time <= 240; time += 60) look(time, 0.5);
  const [before, readBefore] = [places(lights, last, 500), reads];
  look(500, 0.55);
  expect(reads).toBe(readBefore);
  expect(before.size).toBeGreaterThan(25);
  expect(most(before, places(lights, last, 500), 0.05 * WIDTH)).toBeLessThan(1.5);
  now.mockRestore();
});
