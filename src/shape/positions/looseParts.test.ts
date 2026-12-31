import { expect, it } from 'vitest';
import { sortWithout, withoutLooseParts, type Outlined } from './looseParts';
import { findPositions, type Sight } from './positions';
import type { Outline } from '../shot';
import { move, multiply, turnAround, type Motion, type Vec3 } from '../vec';

const LENS = { focal: 800, width: 540, height: 960, lens: { k1: 0, k2: 0 } };
const GROW = 4;

/** On a circle around the middle, looking down at it. */
const cameraAt = (degrees: number): Motion => ({ R: multiply(turnAround([1, 0, 0], 0.7), turnAround([0, 1, 0], (degrees * Math.PI) / 180)), t: [0, 0, 3] });

type Ball = { at: Vec3; size: number };
function outlineOf(from: Motion, balls: Ball[]): Outline {
  const [width, height] = [LENS.width / GROW, LENS.height / GROW];
  const mask = new Uint8Array(width * height);
  for (const { at, size } of balls) {
    const [x, y, z] = move(from, at);
    const [u, v, r] = [(LENS.focal * x) / z / GROW + width / 2, (LENS.focal * y) / z / GROW + height / 2, (LENS.focal * size) / z / GROW];
    for (let i = 0; i < mask.length; i++) if (Math.hypot((i % width) + 0.5 - u, Math.floor(i / width) + 0.5 - v) < r) mask[i] = 255;
  }
  return { mask, width, height };
}
/** Pictures all around. `ballsIn` tells what each has in its outline. */
const film = (ballsIn: (picture: number) => Ball[]) => Array.from({ length: 36 }, (_, picture): Outlined => ({ ...cameraAt(picture * 10), picture, outline: outlineOf(cameraAt(picture * 10), ballsIn(picture)) }));
const areaOf = ({ mask }: Outline) => mask.filter((v) => v > 128).length;

const OBJECT: Ball = { at: [0, 0, 0], size: 0.25 };
const BEHIND: Ball = { at: [0, -0.1, -0.7], size: 0.12 };

it('takes out something behind the object that a few pictures in a row have in their outline', () => {
  const changed = withoutLooseParts(film((i) => (i < 4 ? [OBJECT, BEHIND] : [OBJECT])), LENS);
  expect([...changed.keys()]).toEqual([0, 1, 2, 3]);
  expect(areaOf(changed.get(0)!)).toBe(areaOf(outlineOf(cameraAt(0), [OBJECT])));
});

it('keeps both parts of an object that has two', () => {
  const other: Ball = { at: [0.6, 0, 0], size: 0.2 };
  expect(withoutLooseParts(film(() => [OBJECT, other]), LENS).size).toBe(0);
});

it('keeps what a hand cuts off from the rest', () => {
  const sights = film(() => [OBJECT]);
  const { mask, width } = sights[5].outline;
  for (let i = 0; i < mask.length; i++) if (Math.abs(Math.floor(i / width) - 125) < 3) mask[i] = 0;
  expect(withoutLooseParts(sights, LENS).size).toBe(0);
});

/** Turned around the middle of the room, `per` pictures at a time. */
const lyingIn = (ways: number, per: number, ballsIn: (degrees: number, picture: number) => Ball[]) =>
  Array.from({ length: ways * per }, (_, picture): Sight => {
    const from = cameraAt((picture * 360) / per);
    return { ...from, picture, outline: outlineOf(from, ballsIn((Math.floor(picture / per) * 360) / ways, picture)), object: NONE, room: NONE, hand: false };
  });
const NONE = { n: 0, x: new Float32Array(), y: new Float32Array(), scale: new Float32Array(), angle: new Float32Array(), look: new Uint8Array(), tint: new Float32Array() };
const along = (degrees: number, far: number): Vec3 => [far * Math.cos((degrees * Math.PI) / 180), 0, far * Math.sin((degrees * Math.PI) / 180)];
const sort = (sights: Sight[]) => sortWithout(sights, LENS, (some) => findPositions(some, LENS));

it.each([2, 3, 4])('keeps both parts of an object that was turned to lie in %i ways', (ways) => {
  expect(sort(lyingIn(ways, 20, (degrees) => [OBJECT, { at: along(degrees, 0.6), size: 0.2 }])).outlines.size).toBe(0);
});

it.each([2, 3, 4])('keeps what a finger cuts off from something long that lay in %i ways', (ways) => {
  const rod = (degrees: number, picture: number) =>
    Array.from({ length: 25 }, (_, n) => n * 0.0375 - 0.3).filter((far) => picture % 7 !== 3 || Math.abs(far - 0.2) > 0.14).map((far): Ball => ({ at: along(degrees, far), size: 0.1 }));
  expect(sort(lyingIn(ways, 20, rod)).outlines.size).toBe(0);
});

it('finds that nobody touched the object once what is behind it is gone', () => {
  const { positions, outlines } = sort(lyingIn(1, 36, (_, picture) => (picture < 4 ? [OBJECT, BEHIND] : [OBJECT])));
  expect([...outlines.keys()]).toEqual([0, 1, 2, 3]);
  expect(positions.map(({ length }) => length)).toEqual([36]);
});

/** The phone goes round once and is then held where it began. */
const heldAtTheEnd = (held: number, ballsIn: (picture: number) => Ball[]) =>
  Array.from({ length: 36 + held }, (_, picture): Sight => {
    const from = cameraAt(Math.min(picture, 36) * 10);
    return { ...from, picture, outline: outlineOf(from, ballsIn(picture)), object: NONE, room: NONE, hand: false };
  });

it('counts many pictures from one spot as one, as when the phone is held still at the end', () => {
  const { positions, outlines } = sort(heldAtTheEnd(12, (picture) => (picture < 4 || picture >= 36 ? [OBJECT, BEHIND] : [OBJECT])));
  expect(outlines.size).toBe(16);
  expect(positions.map(({ length }) => length)).toEqual([48]);
});

it('keeps what is loose from many sides, however long the phone was held where nothing is', () => {
  const partsIn = (picture: number) => (picture >= 6 && picture < 12 ? [BEHIND] : picture >= 22 && picture < 28 ? [{ at: [0.7, -0.1, 0] as Vec3, size: 0.12 }] : []);
  const sights = heldAtTheEnd(30, (picture) => [OBJECT, ...partsIn(picture)]);
  // A third of the sides, but fewer than one picture in five.
  expect(withoutLooseParts(sights, LENS).size).toBe(12);
  expect(sort(sights).outlines.size).toBe(0);
});
