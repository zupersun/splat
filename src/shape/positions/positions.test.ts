import { describe, expect, it } from 'vitest';
import type { Features } from '../cameras/features';
import { comparePictures, findPositions, handsOn, realHands, type Sight } from './positions';
import type { Outline } from '../shot';
import { add, dice, move, multiply, scale, turn, turnAround, type Mat3, type Motion, type Vec3 } from '../vec';

const LENS = { focal: 800, width: 540, height: 960, lens: { k1: 0, k2: 0 } };
const random = dice(3);
const around = (size: number): Vec3 => [(random() - 0.5) * size, (random() - 0.5) * size, (random() - 0.5) * size];

interface Spot {
  at: Vec3;
  look: number[];
}
const spots = (count: number, size: number): Spot[] =>
  Array.from({ length: count }, () => ({ at: around(size), look: Array.from({ length: 128 }, () => Math.floor(random() * 256)) }));
const [ROOM, OBJECT] = [spots(80, 3), spots(40, 0.3)];

/** On an arc around the middle, looking down at it. */
function cameraAt(degrees: number): Motion {
  const R = multiply(turnAround([1, 0, 0], 0.7), turnAround([0, 1, 0], (degrees * Math.PI) / 180));
  return { R, t: [0, 0, 3] };
}

function seen(from: Motion, list: Spot[]): Features & { tint: Float32Array } {
  const at = list.map((spot) => move(from, spot.at));
  return {
    n: list.length,
    x: Float32Array.from(at, ([x, , z]) => (LENS.focal * x) / z + LENS.width / 2),
    y: Float32Array.from(at, ([, y, z]) => (LENS.focal * y) / z + LENS.height / 2),
    scale: new Float32Array(list.length),
    angle: new Float32Array(list.length),
    look: Uint8Array.from(list.flatMap((spot) => spot.look)),
    tint: new Float32Array(list.length * 3),
  };
}

/** A blob around every spot. Without blobs of its own, the object is a ball. */
function outlineOf(from: Motion, list?: Spot[]): Outline {
  const [grow, blobs] = [4, list?.map((spot) => ({ at: spot.at, size: 0.03 })) ?? [{ at: [0, 0, 0] as Vec3, size: 0.25 }]];
  const [width, height] = [LENS.width / grow, LENS.height / grow];
  const mask = new Uint8Array(width * height);
  for (const { at, size } of blobs) {
    const [x, y, z] = move(from, at);
    const [u, v, r] = [(LENS.focal * x) / z / grow + width / 2, (LENS.focal * y) / z / grow + height / 2, (LENS.focal * size) / z / grow];
    for (let b = Math.floor(v - r - 1); b <= v + r + 1; b++) for (let a = Math.floor(u - r - 1); a <= u + r + 1; a++) mask[b * width + a] = Math.max(mask[b * width + a], 255 * Math.max(0, Math.min(1, r + 0.5 - Math.hypot(a + 0.5 - u, b + 0.5 - v))));
  }
  return { mask, width, height };
}

const turned = (list: Spot[], R: Mat3) => list.map((spot) => ({ ...spot, at: turn(R, spot.at) }));

/** Like the stickers of a cube: the same few looks come back every 72 degrees around, though not at the same heights. A picture shows the 72 degrees that face it. */
const LOOKS = spots(18, 1).map((spot) => spot.look);
function repeating(degrees: number): Spot[] {
  const first = Math.ceil((180 - degrees - 36) / 8);
  return numbers(first, first + 9).flatMap((column) =>
    numbers(0, 2).map((row) => {
      const way = (column * 8 * Math.PI) / 180;
      return { at: [0.5 * Math.sin(way), (row - 0.5) * 0.4 + 0.25 * Math.sin(column * 2.4), 0.5 * Math.cos(way)] as Vec3, look: LOOKS[(((column % 9) + 9) % 9) * 2 + row] };
    }),
  );
}

/** Picture `i` of a walk around the object. `believed` is where the solver put the camera. */
function sight(i: number, object = OBJECT, believed = cameraAt(i * 6)): Sight {
  const real = cameraAt(i * 6);
  return { ...believed, picture: i, object: seen(real, object), room: seen(real, ROOM), outline: outlineOf(real, object.length ? object : OBJECT), hand: false };
}
const numbers = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => from + i);
/** The solver got the direction right, and the place wrong. */
const misplaced = (i: number): Motion => {
  const { R, t } = cameraAt(i * 6);
  return { R: multiply(turnAround([1, 0, 0], 0.05), R), t: add(t, [0.5, 0.4, 0]) };
};

describe('findPositions', () => {
  it('keeps a scan together while the object lies still', () => {
    expect(findPositions(numbers(0, 12).map((i) => sight(i)), LENS)).toEqual([numbers(0, 12)]);
  });

  it('starts a new position when the object is turned', () => {
    const other = turned(OBJECT, turnAround([0, 1, 0], 1.4));
    const scan = numbers(0, 16).map((i) => sight(i, i < 8 ? OBJECT : other));
    expect(findPositions(scan, LENS)).toEqual([numbers(0, 8), numbers(8, 16)]);
  });

  it('finds everything it needs in pictures that were compared before', () => {
    const other = turned(OBJECT, turnAround([0, 1, 0], 1.4));
    const scan = numbers(0, 16).map((i) => sight(i, i < 8 ? OBJECT : other));
    const compared = comparePictures(scan);
    const missing: string[] = [];
    const groups = findPositions(scan, LENS, (kind, a, b) => {
      const found = compared.get(`${kind} ${a} ${b}`);
      if (!found) missing.push(`${kind} ${a} ${b}`);
      return found;
    });
    expect(missing).toEqual([]);
    expect(groups).toEqual(findPositions(scan, LENS));
  });

  it('does not take chance matches between far apart pictures for a turn', () => {
    const scan = numbers(0, 12).map((i) => ({ ...cameraAt(i * 20), picture: i, object: seen(cameraAt(i * 20), repeating(i * 20)), room: seen(cameraAt(i * 20), []), outline: outlineOf(cameraAt(i * 20)), hand: false }));
    expect(findPositions(scan, LENS)).toEqual([numbers(0, 12)]);
  });

  /** Of six matches with each picture before, one is right. */
  const hardlyMatching = (i: number, list: Spot[]) => seen(cameraAt(i * 6), list.slice(0, 6).map((spot, k) => (k < 1 ? spot : { ...spot, at: around(0.3) })));

  it('goes by the outlines when hardly any detail on a still object matches', () => {
    const poor = [4, 5, 6, 7, 8];
    const scan = numbers(0, 16).map((i) => ({ ...sight(i), ...(poor.includes(i) && { object: hardlyMatching(i, OBJECT) }) }));
    expect(findPositions(scan, LENS)).toEqual([numbers(0, 16)]);
  });

  it('leaves out the few pictures of an object that was quickly turned over', () => {
    const over = turned(OBJECT, turnAround([1, 0, 0], 1.6));
    const scan = numbers(0, 18).map((i) => ({ ...sight(i, i < 14 ? OBJECT : over), object: seen(cameraAt(i * 6), i < 14 ? OBJECT : []) }));
    expect(findPositions(scan, LENS)).toEqual([numbers(0, 14)]);
  });

  it('keeps chrome together, on which most spots are reflections that slide', () => {
    const sliding = (i: number) => seen(cameraAt(i * 6), OBJECT.map((spot, k) => (k % 4 < 1 ? spot : { ...spot, at: around(0.3) })));
    const scan = numbers(0, 16).map((i) => ({ ...sight(i), object: sliding(i), outline: outlineOf(cameraAt(i * 6)) }));
    expect(findPositions(scan, LENS)).toEqual([numbers(0, 16)]);
  });

  /** Nothing on the object matches, and its outlines are drawn a little wrong, now larger, now smaller. */
  const ragged = (i: number, list: Spot[], by = 0.004) => outlineOf(cameraAt(i * 6), list.map((spot) => ({ ...spot, at: scale(spot.at, 1 + by * [3, -4, 2, -1, 4, -3][i % 6]) })));
  const bare = (i: number, list: Spot[], by?: number): Sight => ({ ...sight(i), object: seen(cameraAt(i * 6), []), outline: ragged(i, list, by) });

  it('keeps a still object with ragged outlines together after pictures with a hand', () => {
    const scan = numbers(0, 20).map((i) => ({ ...bare(i, OBJECT, 0.008), hand: i === 9 || i === 10 }));
    expect(findPositions(scan, LENS)).toEqual([numbers(0, 20).filter((i) => i !== 9 && i !== 10)]);
  });

  it('keeps the positions of a turned object with ragged outlines apart', () => {
    const other = turned(OBJECT, turnAround([0, 1, 0], 1.4));
    const scan = numbers(0, 20).map((i) => ({ ...bare(i, i < 10 ? OBJECT : other, 0.008), hand: i === 9 || i === 10 }));
    expect(findPositions(scan, LENS)).toEqual([numbers(0, 9), numbers(11, 20)]);
  });

  it('does not take a ball that was turned on the spot for a still one', () => {
    const other = turned(OBJECT, turnAround([0, 1, 0], 1.4));
    const scan = numbers(0, 16).map((i) => ({ ...sight(i, i < 8 ? OBJECT : other), outline: outlineOf(cameraAt(i * 6)) }));
    expect(findPositions(scan, LENS)).toEqual([numbers(0, 8), numbers(8, 16)]);
  });

  it('does not believe in a hand where the object lies as before', () => {
    const scan = numbers(0, 20).map((i) => ({ ...sight(i), hand: i > 8 && i < 13 }));
    expect(realHands(scan, LENS)).toEqual(scan.map(() => false));
    expect(findPositions(scan, LENS)).toEqual([numbers(0, 20)]);
    // One that hides the object, or turns it.
    const other = turned(OBJECT, turnAround([0, 1, 0], 1.4));
    const real = numbers(0, 20).map((i) => ({ ...sight(i, i === 9 ? [] : i === 10 ? turned(OBJECT, turnAround([0, 1, 0], 0.7)) : i > 10 ? other : OBJECT), hand: i === 9 || i === 10 }));
    expect(realHands(real, LENS)).toEqual(real.map(({ hand }) => hand));
  });

  it('believes in a hand that covers part of an object that lies still', () => {
    const scan = numbers(0, 20).map((i) => ({ ...sight(i), hand: i === 9 || i === 10 }));
    const { outline } = scan[9];
    const mask = outline.mask.slice();
    const top = Math.floor(mask.findIndex((v) => v > 128) / outline.width);
    mask.fill(0, 0, (top + 8) * outline.width);
    scan[9].outline = { ...outline, mask };
    expect(realHands(scan, LENS)).toEqual(scan.map((_, i) => i === 9));
  });

  it('does not take an outline for cut off because the object is turned over soon after', () => {
    const over = turned(OBJECT, turnAround([1, 0, 0], 2));
    const scan = numbers(0, 40).map((i) => ({ ...sight(i, i < 20 ? OBJECT : over), hand: [2, 15, 17, 22].includes(i) }));
    expect(realHands(scan, LENS)).toEqual(scan.map(() => false));
  });

  describe('when only pictures close together share spots', () => {
    const all = spots(400, 0.3);
    /** `from` is the first picture whose spots none before it share. */
    const passing = (i: number, from: number, object = OBJECT): Sight => ({ ...sight(i, all.slice(i * 8 + (i < from ? 0 : 100), i * 8 + 32 + (i < from ? 0 : 100))), outline: outlineOf(cameraAt(i * 6), object) });

    it('knows an outline by way of the others, also of those with a hand', () => {
      const over = turned(OBJECT, turnAround([1, 0, 0], 2));
      const scan = numbers(0, 24).map((i) => ({ ...passing(i, 13, i < 13 ? OBJECT : over), hand: i > 5 && i < 13 }));
      expect(realHands(scan, LENS)).toEqual(scan.map(() => false));
    });

    it('does not take a picture for cut off because no clear one looks like it', () => {
      const scan = numbers(0, 20).map((i) => ({ ...passing(i, 4), hand: i < 4 }));
      expect(realHands(scan, LENS)).toEqual(scan.map(() => false));
    });
  });

  it('does not take a few matches for a still object when a hand came in between', () => {
    // A carton with the same print on both sides, turned round. The blurred pictures 8 and 11 tell nothing.
    const other = spots(40, 0.3);
    const [hand, blurred] = [[7, 9, 10], [8, 11]];
    const showing = (i: number) => (blurred.includes(i) ? [] : i < 7 ? OBJECT : i === 12 ? [...other, ...OBJECT.slice(0, 3)] : other);
    const scan = numbers(0, 20).map((i) => ({ ...sight(i, showing(i)), outline: outlineOf(cameraAt(i * 6), i < 8 ? OBJECT : other), hand: hand.includes(i) }));
    expect(findPositions(scan, LENS).map((group) => [group.some((i) => i < 7), group.some((i) => i > 11)])).toEqual([[true, false], [false, true]]);
  });

  it('does not reject a camera over a few stray matches in the room', () => {
    const room = ROOM.slice(0, 16);
    const strays = room.map((spot, k) => (k < 5 ? { ...spot, at: around(3) } : spot));
    const scan = numbers(0, 12).map((i) => ({ ...sight(i, []), room: seen(cameraAt(i * 6), i < 6 ? room : strays) }));
    expect(findPositions(scan, LENS)).toEqual([numbers(0, 12)]);
  });

  it('leaves out a picture whose camera does not agree with the room, even when the object says nothing', () => {
    const scan = numbers(0, 12).map((i) => sight(i, [], i === 5 ? misplaced(i) : undefined));
    expect(findPositions(scan, LENS)).toEqual([numbers(0, 12).filter((i) => i !== 5)]);
  });

  it('does not guess across two pictures in a row that do not agree with the room', () => {
    const elsewhere = (i: number): Motion => ({ R: cameraAt(i * 6).R, t: add(cameraAt(i * 6).t, turn(cameraAt(i * 6).R, [0.6, 0.5, 0.2])) });
    const scan = numbers(0, 16).map((i) => sight(i, [], i === 7 || i === 8 ? misplaced(i) : i < 7 ? undefined : elsewhere(i)));
    expect(findPositions(scan, LENS)).toEqual([numbers(0, 7), numbers(9, 16)]);
  });

  it('keeps apart two halves of a scan that the solver did not fit together', () => {
    const scan = numbers(0, 16).map((i) => sight(i, [], i < 8 ? undefined : { R: cameraAt(i * 6).R, t: add(cameraAt(i * 6).t, turn(cameraAt(i * 6).R, [0.6, 0.5, 0.2])) }));
    expect(findPositions(scan, LENS)).toEqual([numbers(0, 8), numbers(8, 16)]);
  });
});

it('believes in a hand in up to half of the pictures, as when somebody turns the object bit by bit', () => {
  const inEvery = (tenth: number) => numbers(0, 60).map((i) => i % 10 < tenth);
  expect(handsOn([...inEvery(4), true, true])).toEqual([...inEvery(4), true, true]);
  // So many are more likely warm wood.
  expect(handsOn(inEvery(6)).some(Boolean)).toBe(false);
});
