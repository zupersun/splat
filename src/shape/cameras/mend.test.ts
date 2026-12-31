import { describe, expect, it } from 'vitest';
import type { RoomPairs, SolvedScan } from './cameras';
import type { PictureFeatures } from './features';
import { mendCameras } from './mend';
import { checkPair } from './pairCheck';
import { add, degreesApart, dice, length, move, multiply, positionOf, subtract, turnAround, type Motion, type Vec3 } from '../vec';

const [FOCAL, WIDTH, HEIGHT] = [768, 540, 960];
const random = dice(5);
const ROOM = Array.from({ length: 200 }, (): Vec3 => [(random() - 0.5) * 3, (random() - 0.5) * 2, (random() - 0.5) * 3]);

/** On an arc around the middle. */
function cameraAt(i: number): Motion {
  return { R: multiply(turnAround([1, 0, 0], 0.6), turnAround([0, 1, 0], i * 0.12)), t: [0, 0, 4] };
}

/** Feature `k` of every picture shows spot `k` of the room. */
function picture(i: number): PictureFeatures {
  const at = ROOM.map((spot) => move(cameraAt(i), spot));
  const room = { n: ROOM.length, x: Float32Array.from(at, ([x, , z]) => (FOCAL * x) / z + WIDTH / 2), y: Float32Array.from(at, ([, y, z]) => (FOCAL * y) / z + HEIGHT / 2) };
  return { room, object: { n: 0 }, width: WIDTH, height: HEIGHT } as unknown as PictureFeatures;
}
const PICTURES = Array.from({ length: 12 }, (_, i) => picture(i));

/** Pictures at most three apart have `most` spots in common, and those of `lonely` with all others only a few that look alike by chance. */
function pairsWith(lonely: number[] = [], most = 80): RoomPairs {
  const check: RoomPairs['check'] = async (pairs) => pairs.map(checkPair);
  const match: RoomPairs['match'] = async (pairs) => pairs.map(([a, b]) => {
    if (Math.abs(a - b) > 3) return [];
    const chance = lonely.includes(a) || lonely.includes(b);
    return Array.from({ length: chance ? 24 : most }, (_, k) => [(k * 7 + a) % 200, chance ? (k * 31 + b * 3) % 200 : (k * 7 + a) % 200]).flat();
  });
  return { match, check, checkOthers: check };
}

const solvedWith = (cameras: [number, Motion][]): SolvedScan => ({ cameras: cameras.map(([i, motion]) => ({ picture: i, ...motion })), focal: FOCAL, width: WIDTH, height: HEIGHT, lens: { k1: 0, k2: 0 }, points: ROOM });
const all = Array.from({ length: 12 }, (_, i): [number, Motion] => [i, cameraAt(i)]);
const elsewhere = (i: number): Motion => ({ R: multiply(turnAround([0, 1, 0], 0.4), cameraAt(i).R), t: add(cameraAt(i).t, [0.3, 0.2, 0]) });

function expectRight({ cameras }: SolvedScan, pictures: number[]) {
  expect(cameras.map((camera) => camera.picture)).toEqual(pictures);
  for (const camera of cameras) {
    expect(degreesApart(camera.R, cameraAt(camera.picture).R)).toBeLessThan(0.1);
    expect(length(subtract(positionOf(camera), positionOf(cameraAt(camera.picture))))).toBeLessThan(0.02);
  }
}
const numbers = all.map(([i]) => i);

describe('mendCameras', () => {
  it('leaves cameras alone that agree with each other', async () => {
    const solved = solvedWith(all);
    expect(await mendCameras(solved, PICTURES, pairsWith())).toEqual(solved);
  });

  it('puts cameras right that the pictures next to them contradict', async () => {
    const solved = solvedWith(all.map(([i, right]) => [i, i > 8 ? elsewhere(i) : right]));
    expectRight(await mendCameras(solved, PICTURES, pairsWith()), numbers);
  });

  it('places pictures that the solver left out, one after the other', async () => {
    expectRight(await mendCameras(solvedWith(all.filter(([i]) => i < 6)), PICTURES, pairsWith()), numbers);
  });

  it('places many at once where most of a scan is new, and those out of reach after them', async () => {
    const lines: string[] = [];
    const added = await mendCameras(solvedWith(all.filter(([i]) => i < 6)), PICTURES, pairsWith([], 200), (line) => lines.push(line), true);
    expectRight(added, numbers);
    // Pictures share spots with those up to three apart, so 9 to 11 had to wait for 6 to 8.
    expect(lines[0].match(/placed ([^;]*)/)![1].match(/\d+(?= \()/g)).toEqual(['6', '7', '8', '9', '10', '11']);
  });

  it('places a picture with too few matches for the solver', async () => {
    expectRight(await mendCameras(solvedWith(all.filter(([i]) => i !== 11)), PICTURES, pairsWith([], 40)), numbers);
  });

  it('gives a right camera its place back after its only neighbour was put right', async () => {
    // Pictures 0 to 5 hang together, and 6 shares something with the wrong picture 5 only.
    const { match, ...rest } = pairsWith();
    const pairs: RoomPairs = { ...rest, match: async (asked) => (await match(asked)).map((found, k) => (asked[k][1] === 6 ? (asked[k][0] === 5 ? found.slice(0, 60) : []) : found)) };
    const solved = solvedWith(all.slice(0, 7).map(([i, right]) => [i, i === 5 ? elsewhere(5) : right]));
    expectRight(await mendCameras(solved, PICTURES.slice(0, 7), pairs), numbers.slice(0, 7));
  });

  it('leaves out a wrong camera that cannot be placed, though it agrees with the odd match by chance', async () => {
    // 9, 10 and 11 share spots that no other picture shows, so nothing known tells where 11 was.
    const { match, ...rest } = pairsWith();
    const spots = (from: number, count: number) => Array.from({ length: count }, (_, n) => [from + n, from + n]).flat();
    const pairs: RoomPairs = { ...rest, match: async (asked) => (await match(asked)).map((found, k) => (asked[k][1] === 11 ? (asked[k][0] === 10 ? spots(140, 60) : []) : found.length ? spots(0, 80) : [])) };
    expectRight(await mendCameras(solvedWith(all.map(([i, right]) => [i, i === 11 ? elsewhere(11) : right])), PICTURES, pairs), numbers.slice(0, 11));
  });

  it('leaves out a picture that only looks alike by chance', async () => {
    const without = numbers.filter((i) => i !== 11);
    expectRight(await mendCameras(solvedWith(all.filter(([i]) => i !== 11)), PICTURES, pairsWith([11])), without);
  });
});
