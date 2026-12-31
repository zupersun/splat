import { beforeEach, expect, it, vi } from 'vitest';
import type { Piece } from './crew';
import type { Lens, Outline } from '../shot';

/** The pictures that were cut out, in that order. */
let cut: number[] = [];
const turn = () => new Promise((resolve) => setTimeout(resolve));
let onCut = (_: number) => {};
/** When that picture is just being cut out. */
const isAt = (index: number) => new Promise<void>((resolve) => { onCut = (i) => { if (i === index) resolve(); }; });
/** Everything that the helpers did. */
let done: string[] = [];
vi.mock('./helpers', () => ({
  Helpers: class {
    all = async (pieces: Piece[]) => {
      done.push('asked');
      await turn();
      return pieces.map(() => []);
    };
    each = async (next: () => [Piece, (outcome: unknown) => void] | undefined) => {
      for (let job = next(); job; job = next()) {
        const { index } = (job[0] as unknown as { order: { image: { index: number } } }).order.image;
        cut.push(index);
        done.push(`cut ${index}`);
        onCut(index);
        await turn();
        job[1]({ size: index, camera: { f: 0 }, from: { wide: 1920, shrink: 0.5 } });
      }
    };
    end() {}
  },
}));
vi.mock('../cameras/cameras', () => ({ PHONE_LENS: 0.9 }));
vi.mock('../cameras/match', () => ({}));
const { PictureWork } = await import('./pictureWork');

beforeEach(() => { [cut, done] = [[], []]; });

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
  expect((await work.cutFor({ focal: 800, width: 960, lens, positions: [[0, 2, 3]] }))!.shots.map((shot) => shot && shot.size)).toEqual([0, null, 2, 3]);
});

it('gives nothing when another lens was found in the end, and leaves out those that are too many to hold', async () => {
  const work = new PictureWork(() => {});
  work.cutOut(input(4), { focal: 800, width: 960, lens, positions: [] });
  expect(await work.cutFor({ focal: 801, width: 960, lens, positions: [] })).toBeUndefined();
  expect(await work.cutFor({ focal: 800, width: 960, lens: { k1: 0.1, k2: 0.3 }, positions: [] })).toBeUndefined();
  const many = new PictureWork(() => {});
  const positions = [Array.from({ length: 70 }, (_, i) => i)];
  many.cutOut(input(70), { focal: 800, width: 960, lens, positions });
  const { shots } = (await many.cutFor({ focal: 800, width: 960, lens, positions }))!;
  expect(shots.map((shot) => !!shot)).toEqual(positions[0].map((i) => i < 40));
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
  expect((await work.cutFor({ focal: 800, width: 960, lens, positions: [[0]] }))!.shots.map((shot) => shot && shot.size)).toEqual([0, null, undefined]);
});

it('goes on with all of them until somebody asks', async () => {
  const work = new PictureWork(() => {});
  work.cutOut(input(5), { focal: 800, width: 960, lens, positions: [[3]] });
  await vi.waitFor(() => expect(cut).toEqual([3, 0, 1, 2, 4]));
  await turn();
  expect((await work.cutFor({ focal: 800, width: 960, lens, positions: [[3]] }))!.shots.filter(Boolean)).toHaveLength(5);
});

it('keeps what it cut out when more is known, but not with another outline', async () => {
  const work = new PictureWork(() => {});
  const seen = { focal: 800, width: 960, lens };
  work.cutOut(input(4), { ...seen, positions: [] });
  await isAt(2);
  const { outlines, ...rest } = input(5);
  work.cutOut({ ...rest, outlines: outlines.map((one, i) => (i === 1 ? { ...one!, mask: new Uint8Array(4).fill(9) } : one && { ...one })) }, { ...seen, positions: [[4]] });
  const { shots } = (await work.cutFor({ ...seen, positions: [[0, 1, 2, 3, 4]] }))!;
  expect(shots.map((shot) => shot?.size)).toEqual([0, 1, 2, 3, 4]);
  expect(cut).toEqual([0, 1, 2, 1, 3, 4]);
});

it('uses them for another focal length when the lens has no bend', async () => {
  const work = new PictureWork(() => {});
  const straight = { k1: 0, k2: 0 };
  work.cutOut(input(2), { focal: 800, width: 960, lens: straight, positions: [] });
  const found = (await work.cutFor({ focal: 700, width: 960, lens: straight, positions: [[0, 1]] }))!;
  expect(found.focal).toBe(700);
  expect(found.shots.map((shot) => shot!.camera.f)).toEqual([700, 700]);
  expect(cut).toEqual([0, 1]);
});

it('lets everybody else have the helpers first', async () => {
  const work = new PictureWork(() => {});
  work.cutOut(input(4), { focal: 800, width: 960, lens, positions: [] });
  await isAt(0);
  const { pairs, features, matches } = work as unknown as { pairs: { check(pairs: object[]): Promise<unknown> }; features: object[]; matches: Map<number, number[]> };
  features.push(...[0, 1].map(() => ({ room: { x: [], y: [] }, width: 960, height: 540 })));
  matches.set(1, []);
  await pairs.check([{ a: 0, b: 1 }]);
  await work.cutFor({ focal: 800, width: 960, lens, positions: [[0, 1, 2, 3]] });
  expect(done).toEqual(['cut 0', 'asked', 'cut 1', 'cut 2', 'cut 3']);
});

it('stops when the person films on', async () => {
  const work = new PictureWork(() => {});
  work.cutOut(input(9), { focal: 800, width: 960, lens, positions: [] });
  await isAt(0);
  work.goOnFilming();
  await turn();
  await turn();
  expect(cut).toEqual([0]);
  work.end();
});

it('waits with an early lens until filming is over, as the outline model is still open before', async () => {
  const work = new PictureWork(() => {});
  const seen = { focal: 800, width: 960, lens, positions: [] };
  work.cutOutOnceOver(input(3), seen);
  await turn();
  expect(cut).toEqual([]);
  work.hurry();
  await vi.waitFor(() => expect(cut).toEqual([0, 1, 2]));
  work.cutOutOnceOver(input(4), seen); // Now it need not wait.
  await vi.waitFor(() => expect(cut).toEqual([0, 1, 2, 3]));
});

it('forgets an early lens when the person films on, or when more is known', async () => {
  const seen = { focal: 800, width: 960, lens, positions: [] };
  const on = new PictureWork(() => {});
  on.cutOutOnceOver(input(3), seen);
  on.goOnFilming();
  on.hurry();
  await turn();
  expect(cut).toEqual([]);
  const known = new PictureWork(() => {});
  known.cutOutOnceOver(input(3), seen);
  known.cutOut(input(2), seen);
  known.hurry();
  await vi.waitFor(() => expect(cut).toEqual([0, 1]));
  await turn();
  expect(cut).toEqual([0, 1]);
});
