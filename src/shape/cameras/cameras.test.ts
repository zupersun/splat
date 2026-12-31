import { expect, it, vi } from 'vitest';
import { solveCameras, withRefined, type RoomPairs } from './cameras';
import { putAway, type PictureFeatures } from './features';

/** What Splat.js was last given of each picture, and what it said then. */
const given: { gray: Uint16Array; asGiven: number[] }[] = [];

/** Moves the first feature of every picture, as Splat.js does when it looks at it more closely. */
vi.mock('splat.js', () => ({
  solveTierOpts: () => ({}),
  runSfM: async (images: { name: string; gray: Uint16Array }[], _log: unknown, _colour: unknown, { _feats }: { _feats: { x: Float32Array; y: Float32Array }[] }) => {
    given.splice(0, Infinity, ...images.map(({ gray }) => ({ gray, asGiven: [...gray] })));
    for (const { x, y } of _feats) [x[0], y[0]] = [x[0] + 0.5, y[0] - 0.5];
    return { cams: images.map((_, imgIdx) => ({ imgIdx, R: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, 0, 0] })), fFeat: 800, k1: 0, k2: 0, points: [] };
  },
}));

const some = (at: number) => ({ n: 2, x: Float32Array.of(at, 20), y: Float32Array.of(at, 30), scale: new Float32Array(2), angle: new Float32Array(2), look: new Uint8Array(256) });
const picture = (at: number) => ({ width: 540, height: 960, gray: putAway(Float32Array.of(0, at / 100, 1)), room: some(at), object: { ...some(1), tint: new Float32Array(6) } }) as unknown as PictureFeatures;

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

it('has the brightness of the pictures in memory only for as long as Splat.js needs it', async () => {
  await solveCameras([picture(10), null, picture(20), picture(50)], 'room', new AbortController().signal, () => {}, () => {}, {} as RoomPairs);
  expect(given.map(({ asGiven }) => asGiven)).toEqual([[0, 6554, 65535], [0, 13107, 65535], [0, 32768, 65535]]);
  expect(given.map(({ gray }) => gray.length)).toEqual([0, 0, 0]);
});
