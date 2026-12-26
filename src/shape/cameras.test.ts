import { expect, it, vi } from 'vitest';
import { solveCameras, withRefined, type RoomPairs } from './cameras';
import type { PictureFeatures } from './features';

/** Moves the first feature of every picture, as Splat.js does when it looks at it more closely. */
vi.mock('splat.js', () => ({
  solveTierOpts: () => ({}),
  runSfM: async (images: { name: string }[], _log: unknown, _colour: unknown, { _feats }: { _feats: { x: Float32Array; y: Float32Array }[] }) => {
    for (const { x, y } of _feats) [x[0], y[0]] = [x[0] + 0.5, y[0] - 0.5];
    return { cams: images.map((_, imgIdx) => ({ imgIdx, R: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, 0, 0] })), fFeat: 800, k1: 0, k2: 0, points: [] };
  },
}));

const some = (at: number) => ({ n: 2, x: Float32Array.of(at, 20), y: Float32Array.of(at, 30), scale: new Float32Array(2), angle: new Float32Array(2), look: new Uint8Array(256) });
const picture = (at: number) => ({ width: 540, height: 960, gray: new Float32Array(), room: some(at), object: { ...some(1), tint: new Float32Array(6) } }) as unknown as PictureFeatures;

it('leaves the features as they were read, so that a second solve begins like the first, and says where the solver found them', async () => {
  const features = [picture(10), null, picture(12), picture(13)];
  const solve = () => solveCameras(features, 'room', new AbortController().signal, () => {}, () => {}, {} as RoomPairs);
  const first = (await solve())!;
  expect(features.map((found) => found?.room.x[0])).toEqual([10, undefined, 12, 13]);
  expect(await solve()).toEqual(first);
  const refined = withRefined(features, first);
  expect(refined.map((found) => found && [found.room.x[0], found.room.y[0], found.room.x[1]])).toEqual([[10.5, 9.5, 20], null, [12.5, 11.5, 20], [13.5, 12.5, 20]]);
  expect(refined[0]!.object).toBe(features[0]!.object);
  expect(withRefined(features, {})).toEqual(features);
});
