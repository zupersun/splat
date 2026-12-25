import { beforeEach, expect, it, vi } from 'vitest';
import type { Piece } from './crew';
import type { PictureFeatures } from './features';
import { PATIENCE_MS } from './patience';
import type { Outline } from './shot';

const COUNT = 5;
let read: number[] = [];
let compared: string[] = [];
let broken = false;
let silent = false;

/** What stands for the looks of a picture's features is its number, so that mixed up pictures show. */
const featuresOf = (index: number) => ({ room: { n: 1, x: [], y: [], look: new Float32Array(1).fill(index) }, object: {} }) as unknown as PictureFeatures;

const numberOf = (picture: Blob) => (picture as unknown as { index: number }).index;
vi.mock('./cameras', () => ({
  PHONE_LENS: 0.9,
  startReader: () => ({ terminate() {} }),
  ask: async (_: Worker, { picture }: { picture: Blob }) => {
    if (silent) return new Promise(() => {});
    read.push(numberOf(picture));
    return { features: featuresOf(numberOf(picture)), took: '' };
  },
  readFeatures: async (pictures: Blob[], ...rest: unknown[]) =>
    pictures.map((_, i) => (rest[7] as PictureFeatures[])[i] ?? (read.push(i), featuresOf(i))),
}));
vi.mock('./match', () => ({
  Matcher: class {
    static open = async () => new this();
    private looks: number[] = [];
    add = ({ desc }: { desc: Float32Array }) => this.looks.push(desc[0]) - 1;
    match = async (pairs: [number, number][]) => {
      if (broken) throw new Error('no graphics chip');
      const both = pairs.map((pair) => pair.map((n) => this.looks[n]));
      compared.push(...both.map((pair) => pair.join('-')));
      return both;
    };
    close() {}
  },
}));
vi.mock('./helpers', () => ({
  Helpers: class {
    all = async (pieces: Piece[]) => pieces.map(() => new Map());
    end() {}
  },
}));
const { PictureWork } = await import('./pictureWork');

const pictures = Array.from({ length: COUNT }, (_, index) => ({ index }) as unknown as Blob);
const outline = (value = 255): Outline => ({ mask: new Uint8Array(4).fill(value), width: 2, height: 2 });
const quit = new AbortController().signal;
const all = pictures.flatMap((_, b) => pictures.slice(0, b).map((_, a): [number, number] => [a, b]));

/** What the solver gets when the first `ahead` pictures came while filming. */
async function solve(ahead: number[], outlines = pictures.map(() => outline())) {
  const work = new PictureWork(() => {});
  for (const i of ahead) {
    work.add(i, { picture: pictures[i], outline: outline(), solvePixels: 960 });
    work.saw(i, {} as never);
  }
  await new Promise((resolve) => setTimeout(resolve, 20));
  const before = { read: [...read], compared: [...compared] };
  const { pairs } = await work.finish({ pictures, sightings: [], outlines, solvePixels: 960 }, quit, () => {}, () => {});
  return { before, matches: await pairs.match(all) };
}

beforeEach(() => {
  [read, compared, broken, silent] = [[], [], false, false];
});

it('gives the same whether it began while filming or not', async () => {
  const late = await solve([]);
  expect(late.before).toEqual({ read: [], compared: [] });
  expect(late.matches).toEqual(all);
  for (const order of [[0, 1, 2, 3, 4], [0, 1, 2], [2, 0, 3]]) expect((await solve(order)).matches).toEqual(all);
});

it('does nothing twice', async () => {
  const { before } = await solve([0, 1, 2]);
  expect(before.read).toEqual([0, 1, 2]);
  expect(before.compared.sort()).toEqual(['0-1', '0-2', '1-2']);
  expect(read.sort()).toEqual([0, 1, 2, 3, 4]);
  expect(compared.length).toBe(all.length);
});

it('forgets what it found when the object turns out to be another one', async () => {
  await solve([0, 1, 2], pictures.map(() => outline(200)));
  expect(read).toEqual([0, 1, 2, 0, 1, 2, 3, 4]);
});

it('leaves it to the end when the graphics chip fails', async () => {
  broken = true;
  const work = new PictureWork(() => {});
  work.add(0, { picture: pictures[0], outline: outline(), solvePixels: 960 });
  work.add(1, { picture: pictures[1], outline: outline(), solvePixels: 960 });
  work.saw(0, {} as never);
  work.saw(1, {} as never);
  await new Promise((resolve) => setTimeout(resolve, 20));
  broken = false;
  const { features, pairs } = await work.finish({ pictures, sightings: [], outlines: pictures.map(() => outline()), solvePixels: 960 }, quit, () => {}, () => {});
  expect(features.filter(Boolean).length).toBe(COUNT);
  expect(await pairs.match([[0, 1]])).toEqual([[0, 1]]);
});

it('leaves it to the end when the worker that reads the pictures stops answering', async () => {
  vi.useFakeTimers();
  silent = true;
  const work = new PictureWork(() => {});
  work.add(0, { picture: pictures[0], outline: outline(), solvePixels: 960 });
  work.saw(0, {} as never);
  const finished = work.finish({ pictures, sightings: [], outlines: pictures.map(() => outline()), solvePixels: 960 }, quit, () => {}, () => {});
  await vi.advanceTimersByTimeAsync(PATIENCE_MS);
  vi.useRealTimers();
  const { features, pairs } = await finished;
  expect(features.filter(Boolean).length).toBe(COUNT);
  expect(await pairs.match([[0, 1]])).toEqual([[0, 1]]);
});

it('gives the same when it was asked for the outcome too early, and more pictures came', async () => {
  const work = new PictureWork(() => {});
  const come = (i: number) => {
    work.add(i, { picture: pictures[i], outline: outline(), solvePixels: 960 });
    work.saw(i, {} as never);
  };
  [0, 1, 2].forEach(come);
  const first = (await work.known([false, false, false], []))!;
  expect(first.pictures).toEqual(pictures.slice(0, 3));
  expect(await work.known([false, false], [])).toBeNull();
  await work.finish(first, quit, () => {}, () => {});
  expect(await work.known([false, false, false], [])).toBeNull();
  [3, 4].forEach(come);
  work.goOnFilming();
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(read).toEqual([0, 1, 2, 3, 4]);
  const { features, pairs } = await work.finish({ pictures, sightings: [], outlines: pictures.map(() => outline()), solvePixels: 960 }, quit, () => {}, () => {});
  expect(features.map((found) => found!.room.look[0])).toEqual([0, 1, 2, 3, 4]);
  expect(await pairs.match(all)).toEqual(all);
  expect(compared).toHaveLength(all.length);
});
