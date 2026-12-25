import { expect, it } from 'vitest';
import type { Portrait } from './portrait';
import { Rests } from './rests';
import type { Look } from './sides';

/** `shows` is a side of the object, or a word for whatever covers it. */
const portrait = (shows: number | string): Portrait => ({
  filled: new Uint8Array(400).fill(255),
  colours: Uint8Array.from({ length: 1200 }, (_, i) =>
    typeof shows === 'string' ? (i * 7919 * (shows.charCodeAt(0) + 3)) % 251 : 128 + 100 * Math.sin(i * 1.7 + ((shows * Math.PI) / 180) * (1 + (i % 2)))),
});
type Shot = [heading: number, shows: number | string | null | undefined, more?: Partial<Look>];
/** What becomes of the pictures: a letter for the state, and which way the object lay. */
const sorted = (shots: Shot[]) => {
  const rests = new Rests();
  shots.forEach(([heading, shows, more], i) => {
    rests.add(i, { side: heading, heading, zero: 0, stayed: false, down: 30, stand: 0, unsure: false, round: false, known: false, guessed: false, flat: false, place: { x: 0.5, y: 0.5 }, ...more }, i * 600);
    if (shows !== undefined) rests.outlined(i, shows === null ? null : portrait(shows));
  });
  return rests.sort();
};
const says = (shots: Shot[]) => sorted(shots).map(({ state, lay }) => (state === 'clear' ? lay : state[0])).join('');
const walk = (from: number, to: number, turned = 0, more?: Partial<Look>): Shot[] =>
  Array.from({ length: Math.abs(to - from) / 10 + 1 }, (_, i) => { const h = from + Math.sign(to - from) * i * 10; return [h, h + turned, more]; });

it('leaves an object alone that nobody touches', () => {
  expect(says(walk(0, 90))).toBe('0000000000');
});

it('sees a turn by the pictures before and after it, whatever was in the way', () => {
  expect(says([...walk(0, 30), [30, 'a'], [30, 'b'], ...walk(30, 0, 90)])).toBe('0000tt1111');
  // Even when nothing was.
  expect(says([...walk(0, 30), ...walk(30, 0, 90)])).toBe('00001111');
});

it('does not take a smeared picture for a hand, or a sharp one after it for a turn', () => {
  const rests = new Rests();
  walk(0, 90).forEach(([heading], i) => {
    const isSmeared = i === 4 || i === 5;
    rests.add(i, { side: heading, heading, zero: 0, stayed: true, down: 30, stand: 0, unsure: false, round: false, known: false, guessed: false, flat: false, place: { x: 0.5, y: 0.5 } }, i * 600, isSmeared ? 110 : 250);
    rests.outlined(i, portrait(isSmeared ? 'a' : heading));
  });
  expect(rests.sort().map(({ state, lay }) => state === 'clear' && lay)).toEqual(Array(10).fill(0));
});

it('does not expect somebody who walks to see what a phone that stands still sees', () => {
  // Something with a lot on it changes quickly on the way round.
  const basket = (from: number, to: number) => walk(from, to).map(([heading]): Shot => [heading, heading * 3.5]);
  const still = Array.from({ length: 12 }, (): Shot => [60, 210]);
  expect(says([...basket(0, 60), ...still, ...basket(70, 130)])).toBe('0'.repeat(26));
});

it('knows a side from before when the object is turned back', () => {
  expect(says([...walk(0, 30), [30, 'a'], ...walk(30, 0, 90), [0, 'b'], ...walk(0, 30)])).toBe('0000t1111t0000');
});

it('finds out how far it was turned once two pictures show a side from before', () => {
  const seen = sorted([...walk(0, 60), [60, 'a'], ...walk(60, 0, 60)]);
  expect(new Set(seen.map(({ lay }) => lay))).toEqual(new Set([0]));
  expect(seen.at(-1)!.side).toBeCloseTo(60, 0);
  expect(seen[8].side).toBeCloseTo(120, 0);
});

it('takes a look that the object has from several sides for no proof', () => {
  // Like a mug from behind, it looks the same up to 90 degrees.
  const mug = (from: number, to: number, turned = 0) => walk(from, to).map(([heading]): Shot => [heading, Math.max(0, heading + turned - 90)]);
  expect(says([...mug(0, 130), [130, 'a'], [130, 'b'], ...mug(130, 180, -90)])).toBe('00000000000000tt111111');
});

it('counts no picture without the object, and goes on afterwards', () => {
  expect(says([...walk(0, 30), [40, null], [40, null], ...walk(30, 60)])).toBe('0000gg0000');
});

it('goes by the landmarks until there are outlines', () => {
  expect(says([[0, undefined], [10, undefined], [10, undefined, { unsure: true }], [10, undefined, { guessed: true }], [20, undefined]])).toBe('00t11');
});

it('starts anew after a pause when nobody knows where the phone is', () => {
  const after = walk(200, 230, -130, { zero: 1 });
  after[0][2] = { zero: 1, unsure: true };
  // It shows sides from 70 on, which were not filmed yet.
  expect(says([...walk(0, 30), ...after])).toBe('00001111');
});
