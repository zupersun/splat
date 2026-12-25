import { expect, it, vi } from 'vitest';
import type { Piece } from './crew';
import type { Lens, Outline } from './shot';

vi.mock('./helpers', () => ({
  Helpers: class {
    all = async (pieces: Piece[]) => pieces.map((piece) => (piece.kind === 'shot' ? { size: (piece.order.image as unknown as { index: number }).index } : null));
    end() {}
  },
}));
vi.mock('./cameras', () => ({}));
vi.mock('./match', () => ({}));
const { PictureWork } = await import('./pictureWork');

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
  work.cutOut(input(4, [1]), { focal: 800, width: 960, lens });
  expect((await work.cutFor({ focal: 800, lens }))!.shots).toEqual([{ size: 0 }, null, { size: 2 }, { size: 3 }]);
});

it('gives nothing when another lens was found in the end, or when there are too many pictures to hold', async () => {
  const work = new PictureWork(() => {});
  work.cutOut(input(4), { focal: 800, width: 960, lens });
  expect(await work.cutFor({ focal: 801, lens })).toBeUndefined();
  expect(await work.cutFor({ focal: 800, lens: { k1: 0.1, k2: 0.3 } })).toBeUndefined();
  const many = new PictureWork(() => {});
  many.cutOut(input(61), { focal: 800, width: 960, lens });
  expect(await many.cutFor({ focal: 800, lens })).toBeUndefined();
});
