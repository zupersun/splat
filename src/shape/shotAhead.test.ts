import { beforeEach, expect, it, vi } from 'vitest';
import type { Piece } from './crew';
import type { Lens, Outline } from './shot';

/** The pictures that were cut out, in that order. */
let cut: number[] = [];
const turn = () => new Promise((resolve) => setTimeout(resolve));
vi.mock('./helpers', () => ({
  Helpers: class {
    each = async (next: () => [Piece, (outcome: unknown) => void] | undefined) => {
      for (let job = next(); job; job = next()) {
        const { index } = (job[0] as unknown as { order: { image: { index: number } } }).order.image;
        cut.push(index);
        await turn();
        job[1]({ size: index });
      }
    };
    end() {}
  },
}));
vi.mock('./cameras', () => ({}));
vi.mock('./match', () => ({}));
const { PictureWork } = await import('./pictureWork');

beforeEach(() => { cut = []; });

const outline: Outline = { mask: new Uint8Array(4), width: 2, height: 2 };
const lens: Lens = { k1: 0.1, k2: 0.2 };
const input = (count: number, without: number[] = []) => ({
  pictures: Array.from({ length: count }, (_, index) => ({ index }) as unknown as Blob),
  outlines: Array.from({ length: count }, (_, i) => (without.includes(i) ? null : outline)),
  sightings: [],
  solvePixels: 960,
});

it('keeps what was cut out with the right picture', async () => {
  const work = new PictureWork(() => {});
  work.cutOut(input(4, [1]), { focal: 800, width: 960, lens, positions: [] });
  expect((await work.cutFor({ focal: 800, lens, positions: [[0, 2, 3]] }))!.shots).toEqual([{ size: 0 }, null, { size: 2 }, { size: 3 }]);
});

it('gives nothing when another lens was found in the end, and leaves out those that are too many to hold', async () => {
  const work = new PictureWork(() => {});
  work.cutOut(input(4), { focal: 800, width: 960, lens, positions: [] });
  expect(await work.cutFor({ focal: 801, lens, positions: [] })).toBeUndefined();
  expect(await work.cutFor({ focal: 800, lens: { k1: 0.1, k2: 0.3 }, positions: [] })).toBeUndefined();
  const many = new PictureWork(() => {});
  const positions = [Array.from({ length: 70 }, (_, i) => i)];
  many.cutOut(input(70), { focal: 800, width: 960, lens, positions });
  const { shots } = (await many.cutFor({ focal: 800, lens, positions }))!;
  expect(shots.map((shot) => !!shot)).toEqual(positions[0].map((i) => i < 60));
});

it('begins with those in which the object lay still, and hands over when they are there', async () => {
  const work = new PictureWork(() => {});
  const seen = { focal: 800, width: 960, lens };
  work.cutOut(input(9), { ...seen, positions: [[1, 2, 5]] });
  const { shots } = (await work.cutFor({ ...seen, positions: [[1, 2, 5], [7]] }))!;
  expect(cut).toEqual([1, 2, 5, 7]);
  expect(shots.map((shot) => shot?.size)).toEqual([undefined, 1, 2, undefined, undefined, 5, undefined, 7, undefined]);
  await turn();
  expect(cut).toHaveLength(4);
  expect((await work.cutFor({ ...seen, positions: [[1, 2, 5], [7]] }))!.shots).toEqual(shots);
});

it('says apart what was not cut out yet, and what shows no object', async () => {
  const work = new PictureWork(() => {});
  work.cutOut(input(3, [1]), { focal: 800, width: 960, lens, positions: [[0]] });
  expect((await work.cutFor({ focal: 800, lens, positions: [[0]] }))!.shots).toEqual([{ size: 0 }, null, undefined]);
});

it('goes on with all of them until somebody asks', async () => {
  const work = new PictureWork(() => {});
  work.cutOut(input(5), { focal: 800, width: 960, lens, positions: [[3]] });
  await vi.waitFor(() => expect(cut).toEqual([3, 0, 1, 2, 4]));
  await turn();
  expect((await work.cutFor({ focal: 800, lens, positions: [[3]] }))!.shots.filter(Boolean)).toHaveLength(5);
});
