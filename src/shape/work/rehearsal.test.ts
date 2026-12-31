import { expect, it, vi } from 'vitest';
import type { SolvedObject, SolveInput } from '../fromScan';
import type { PictureWork } from './pictureWork';
import { Rehearsal } from './rehearsal';

const blob = (index: number) => ({ index }) as unknown as Blob;
const inputOf = (count: number, hand = -1): SolveInput => ({
  pictures: Array.from({ length: count }, (_, i) => blob(i)), sightings: [], outlines: Array.from({ length: count }, () => null), solvePixels: 960,
  hands: Array.from({ length: count }, (_, i) => i === hand), turns: Array.from({ length: count }, (_, i) => [i, 0, 0, 1] as never),
});

/** A solver that is done when told to, and pictures that were all read. */
function set(count = 3) {
  const solves: { count: number; done: () => void; signal: AbortSignal }[] = [];
  const work = {
    known: async (hands: boolean[], turns: SolveInput['turns']) => (hands.length === count ? { ...inputOf(count), hands, turns } : null),
    isAbout: ({ pictures }: SolveInput) => pictures.length === count,
    goOnFilming: vi.fn(),
  };
  const rehearsal = new Rehearsal(work as unknown as PictureWork, ({ pictures }, signal) => new Promise((resolve, reject) => {
    solves.push({ count: pictures.length, signal, done: () => resolve({ positions: [[pictures.length]] } as unknown as SolvedObject) });
    signal.addEventListener('abort', () => reject(signal.reason));
  }));
  const { hands, turns } = inputOf(count);
  return { work, solves, rehearsal, hands, turns, settle: () => new Promise((resolve) => setTimeout(resolve)) };
}

it('hands over what it found, also when it is still busy', async () => {
  const { rehearsal, solves, hands, turns, settle } = set();
  rehearsal.begin(hands, turns);
  await settle();
  const outcome = rehearsal.take(inputOf(3));
  solves[0].done();
  expect(await outcome).toMatchObject({ solved: { positions: [[3]] } });
});

it('stops and lets the work with pictures go on when another one comes', async () => {
  const { rehearsal, solves, work, hands, turns, settle } = set();
  rehearsal.begin(hands, turns);
  await settle();
  rehearsal.drop();
  await settle();
  expect(solves[0].signal.aborted).toBe(true);
  expect(work.goOnFilming).toHaveBeenCalledTimes(1);
  expect(await rehearsal.take(inputOf(3))).toBeNull();
});

it('begins again after another picture, as soon as the one before has stopped', async () => {
  const { rehearsal, solves, hands, turns, settle } = set();
  rehearsal.begin(hands, turns);
  await settle();
  rehearsal.drop();
  rehearsal.begin(hands, turns);
  await settle();
  expect(solves).toHaveLength(2);
  const outcome = rehearsal.take(inputOf(3));
  solves[1].done();
  expect(await outcome).toMatchObject({ solved: { positions: [[3]] } });
});

it('does not begin again when yet another picture came meanwhile', async () => {
  const { rehearsal, solves, hands, turns, settle } = set();
  rehearsal.begin(hands, turns);
  await settle();
  rehearsal.drop();
  rehearsal.begin(hands, turns);
  rehearsal.drop();
  await settle();
  expect(solves).toHaveLength(1);
});

it('is of no use for other pictures, or when hands turned out to be elsewhere', async () => {
  for (const other of [inputOf(4), inputOf(3, 1)]) {
    const { rehearsal, solves, hands, turns, settle } = set();
    rehearsal.begin(hands, turns);
    await settle();
    expect(await rehearsal.take(other)).toBeNull();
    expect(solves[0].signal.aborted).toBe(true);
  }
});

it('does not begin while pictures are still missing, nor twice', async () => {
  const { rehearsal, solves, hands, turns, settle } = set();
  rehearsal.begin(hands.slice(1), turns.slice(1));
  await settle();
  expect(solves).toHaveLength(0);
  rehearsal.begin(hands, turns);
  rehearsal.begin(hands, turns);
  await settle();
  expect(solves).toHaveLength(1);
});

it('leaves it to the build when it fails', async () => {
  const { work, hands, turns, settle } = set();
  const rehearsal = new Rehearsal(work as unknown as PictureWork, async () => { throw new Error('no graphics chip'); });
  rehearsal.begin(hands, turns);
  await settle();
  expect(await rehearsal.take(inputOf(3))).toBeNull();
});

it('is of no use when it did not know of a pause', async () => {
  const { rehearsal, hands, turns, settle } = set();
  rehearsal.begin(hands, turns, []);
  await settle();
  expect(await rehearsal.take({ ...inputOf(3), pauses: [2] })).toBeNull();
});

it('does not keep the build waiting while pictures are still being read', async () => {
  const { hands, turns, settle } = set();
  let asked: AbortSignal | undefined;
  const work = {
    known: (_: unknown, __: unknown, ___: unknown, signal: AbortSignal) => new Promise((resolve) => {
      asked = signal;
      signal.addEventListener('abort', () => resolve(null));
    }),
    isAbout: () => true,
    goOnFilming: vi.fn(),
  };
  const rehearsal = new Rehearsal(work as unknown as PictureWork, async () => null);
  rehearsal.begin(hands, turns);
  await settle();
  expect(await rehearsal.take(inputOf(3))).toBeNull();
  expect(asked!.aborted).toBe(true);
});
