import { beforeEach, expect, it, vi } from 'vitest';
import { alone, type Piece } from './crew';
import type { PictureFeatures } from '../cameras/features';
import type { Outline } from '../shot';
import { dice } from '../vec';

const COUNT = 5;
const MATCHES = 40;
let read: number[] = [];
let checked: string[] = [];

/** The same points in every picture, seen from a little further along each time. A third of them move about. */
function featuresOf(index: number): PictureFeatures {
  const random = dice(1);
  const loose = dice(index + 10);
  const places = Array.from({ length: MATCHES }, (_, k) => {
    const [x, y, z] = [random() - 0.5, random() - 0.5, 2 + random()];
    return k % 3 ? [480 + (900 * (x - index * 0.1)) / z, 270 + (900 * y) / z] : [loose() * 960, loose() * 540];
  });
  const room = { n: MATCHES, x: Float32Array.from(places, ([x]) => x), y: Float32Array.from(places, ([, y]) => y), look: new Float32Array(MATCHES * 128) };
  return { width: 960, height: 540, gray: new Float32Array(1), colours: new Uint8Array(1), room, object: { ...room, n: 0, tint: new Float32Array(0) } } as never;
}

const numberOf = (picture: Blob) => (picture as unknown as { index: number }).index;
vi.mock('../cameras/cameras', () => ({
  PHONE_LENS: 0.9,
  startReader: () => ({ terminate() {} }),
  ask: async (_: Worker, { picture }: { picture: Blob }) => {
    read.push(numberOf(picture));
    return { features: featuresOf(numberOf(picture)), took: '' };
  },
  readFeatures: async (pictures: Blob[], ...rest: unknown[]) =>
    pictures.map((_, i) => (rest[7] as PictureFeatures[])[i] ?? (read.push(i), featuresOf(i))),
}));
vi.mock('../cameras/match', () => ({
  Matcher: class {
    static open = async () => new this();
    private count = 0;
    add = () => this.count++;
    match = async (pairs: [number, number][]) => {
      return pairs.map(() => Array.from({ length: MATCHES * 2 }, (_, k) => k >> 1));
    };
    close() {}
  },
}));
vi.mock('./helpers', () => ({
  Helpers: class {
    all = async (pieces: Piece[]) => {
      for (const piece of pieces) if (piece.kind === 'check') checked.push(...piece.pairs.map(({ a, b }) => `${a}-${b}`));
      return alone().all(pieces);
    };
    end() {}
  },
}));
const { PictureWork } = await import('./pictureWork');

const pictures = Array.from({ length: COUNT }, (_, index) => ({ index }) as unknown as Blob);
const outline = (value = 255): Outline => ({ mask: new Uint8Array(4).fill(value), width: 2, height: 2 });
const quit = new AbortController().signal;
const all = pictures.flatMap((_, b) => pictures.slice(0, b).map((_, a): [number, number] => [a, b]));

/** What the solver gets when the first `ahead` pictures came while filming. `moved` is how many times 4 pixels it has moved every fifth feature. */
async function solve(ahead: number[], outlines = pictures.map(() => outline()), moved = 0) {
  const work = new PictureWork(() => {});
  for (const i of ahead) {
    work.add(i, { picture: pictures[i], outline: outline(), solvePixels: 960 });
    work.saw(i, {} as never);
  }
  await new Promise((resolve) => setTimeout(resolve, 20));
  const before = { read: [...read], checked: [...checked] };
  const { features, pairs } = await work.finish({ pictures, sightings: [], outlines, solvePixels: 960 }, quit, () => {}, () => {});
  const matches = await pairs.match(all);
  const { pairToCheck } = await import('../cameras/pairCheck');
  const closer = (found: PictureFeatures) => ({ ...found, room: { ...found.room, x: found.room.x.map((x, k) => x + (k % 5 ? 0 : 4 * moved)) } });
  const agreeing = await pairs.check(all.map(([a, b], i) => pairToCheck(closer(features[a]!), closer(features[b]!), a, b, matches[i], 0.9)));
  return { before, matches, agreeing };
}

beforeEach(() => {
  [read, checked] = [[], []];
});

it('gives the same whether it began while filming or not', async () => {
  const late = await solve([]);
  expect(late.before).toEqual({ read: [], checked: [] });
  const [found] = late.agreeing;
  expect(found!.length).toBeGreaterThan(20);
  expect(found!.length).toBeLessThan(MATCHES);
  for (const order of [[0, 1, 2, 3, 4], [0, 1, 2], [2, 0, 3]]) {
    [read, checked] = [[], []];
    const { matches, agreeing } = await solve(order);
    expect({ matches, agreeing }).toEqual({ matches: late.matches, agreeing: late.agreeing });
  }
});

it('says the same of a pair whoever asks first: before it, or a solver that has looked at the features more closely', async () => {
  const [early, late] = [await solve([0, 1, 2, 3, 4], undefined, 1), await solve([], undefined, 1)];
  expect(early.agreeing).toEqual((await solve([])).agreeing);
  expect(late.agreeing).toEqual(early.agreeing);
});

it('checks no pair twice', async () => {
  const { before } = await solve([0, 1, 2]);
  expect(before.checked.sort()).toEqual(['0-1', '0-2', '1-2']);
  expect(checked.length).toBe(all.length);
});
