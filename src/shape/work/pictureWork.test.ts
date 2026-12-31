import { beforeEach, expect, it, vi } from 'vitest';
import type { Quaternion } from '../../capture/motion';
import type { Piece } from './crew';
import type { PictureFeatures } from '../cameras/features';
import type { KeptPairs, KeptPicture, Keeper } from './kept';
import { PATIENCE_MS } from './patience';
import type { Outline } from '../shot';

const COUNT = 5;
let read: number[] = [];
let compared: string[] = [];
let broken = false;
let silent = false;
/** The picture that takes until `letGo`. */
let slow: number | undefined;
let letGo = () => {};
let looked: string[] = [];
/** Whole pictures that were looked at before their outline, and those that this was of use for. */
let seen: number[] = [];
let given: number[] = [];

/** What stands for the looks of a picture's features is its number, so that mixed up pictures show. */
const featuresOf = (index: number) => ({ gray: new Blob([Uint8Array.of(index)]), room: { n: 1, x: [], y: [], look: new Float32Array(1).fill(index) }, object: {} }) as unknown as PictureFeatures;

const numberOf = (picture: Blob) => (picture as unknown as { index: number }).index;
/** Workers that read pictures and were ended. */
let ended = 0;
/** Readers at work just now, and the most there were at once. */
let open = 0;
let most = 0;
vi.mock('../cameras/cameras', () => ({
  PHONE_LENS: 0.9,
  startReader: () => {
    most = Math.max(most, ++open);
    return { terminate() { ended++; open--; } };
  },
  ask: async (_: Worker, { kind, picture, ahead }: { kind: string; picture: Blob; ahead?: unknown }) => {
    if (silent) return new Promise(() => {});
    if (kind === 'whole') return { whole: { of: seen[seen.push(numberOf(picture)) - 1] }, took: '' };
    if (ahead) given.push(numberOf(picture));
    if (numberOf(picture) === slow) {
      slow = undefined;
      await new Promise<void>((resolve) => { letGo = resolve; });
    }
    read.push(numberOf(picture));
    return { features: featuresOf(numberOf(picture)), took: '' };
  },
  readFeatures: async (pictures: Blob[], ...rest: unknown[]) =>
    pictures.map((_, i) => {
      const known = (rest[7] as (PictureFeatures | null | undefined)[])[i];
      return known === undefined ? (read.push(i), featuresOf(i)) : known;
    }),
}));
vi.mock('../cameras/match', () => ({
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
    all = async (pieces: Piece[]) => pieces.map((piece) => {
      if (piece.kind === 'check') return piece.pairs.map(() => new Int32Array([0]));
      if (piece.kind !== 'compare') return null;
      const near = piece.pictures.flatMap((p, i) => (p && i !== piece.only ? [[Math.min(i, piece.only!), Math.max(i, piece.only!)].join(' ')] : []));
      looked.push(...near);
      return new Map(near.map((pair) => [`object ${pair}`, [{ a: Number(pair[0]), b: Number(pair[2]) }]]));
    });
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
  [read, compared, looked, broken, silent, slow, seen, given] = [[], [], [], false, false, undefined, [], []];
});

it('gives the same whether it began while filming or not', async () => {
  const late = await solve([]);
  expect(late.before).toEqual({ read: [], compared: [] });
  expect(late.matches).toEqual(all);
  for (const order of [[0, 1, 2, 3, 4], [0, 1, 2], [2, 0, 3]]) expect((await solve(order)).matches).toEqual(all);
});

it('does nothing twice', async () => {
  const { before } = await solve([0, 1, 2]);
  expect(before.read.sort()).toEqual([0, 1, 2]);
  expect(before.compared.sort()).toEqual(['0-1', '0-2', '1-2']);
  expect(read.sort()).toEqual([0, 1, 2, 3, 4]);
  expect(compared.length).toBe(all.length);
});

it('forgets what it found when the object turns out to be another one', async () => {
  await solve([0, 1, 2], pictures.map(() => outline(200)));
  expect(read.slice(0, 3).sort()).toEqual([0, 1, 2]);
  expect(read.slice(3).sort()).toEqual([0, 1, 2, 3, 4]);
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
  expect([...read].sort()).toEqual([0, 1, 2, 3, 4]);
  const { features, pairs } = await work.finish({ pictures, sightings: [], outlines: pictures.map(() => outline()), solvePixels: 960 }, quit, () => {}, () => {});
  expect(features.map((found) => found!.room.look[0])).toEqual([0, 1, 2, 3, 4]);
  expect(await pairs.match(all)).toEqual(all);
  expect(compared).toHaveLength(all.length);
});

it('ends the worker that read the pictures when it goes on filming', async () => {
  const work = new PictureWork(() => {});
  work.add(0, { picture: pictures[0], outline: outline(), solvePixels: 960 });
  work.saw(0, {} as never);
  await work.known([false], []);
  const before = ended;
  work.goOnFilming();
  expect(ended).toBe(before + 1);
});

it('reads only what is wanted at first, and nothing twice when all are asked for then', async () => {
  const work = new PictureWork(() => {});
  const finish = (wanted?: (picture: number) => boolean) => work.finish({ pictures, sightings: [], outlines: pictures.map(() => outline()), solvePixels: 960 }, quit, () => {}, () => {}, wanted);
  const half = await finish((i) => i % 2 === 0);
  expect(half.features.map(Boolean)).toEqual([true, false, true, false, true]);
  await half.pairs.match([[0, 2], [0, 4], [2, 4]]);
  const whole = await finish();
  expect(whole.features.every(Boolean)).toBe(true);
  expect(await whole.pairs.match(all)).toEqual(all);
  expect(read.sort()).toEqual([0, 1, 2, 3, 4]);
  expect(new Set(compared).size).toBe(compared.length);
});

it('reads on while the first pictures are looked at, the newest first, and gives out only what is wanted', async () => {
  const work = new PictureWork(() => {});
  work.isTurned = true;
  const input = { pictures, sightings: [], outlines: pictures.map(() => outline()), solvePixels: 960 };
  await work.finish(input, quit, () => {}, () => {}, (i) => i % 2 === 0);
  expect(read).toEqual([0, 2, 4]);
  work.readOn(input);
  await vi.waitFor(() => expect(read).toEqual([0, 2, 4, 3, 1]));
  const { features } = await work.finish(input, quit, () => {}, () => {}, (i) => i !== 1);
  expect(read).toHaveLength(COUNT);
  expect(features.map((one) => !!one)).toEqual([true, false, true, true, true]);
  work.end();
});

it('reads what is missing side by side as soon as filming is over, half of a long scan first, and nothing twice', async () => {
  const many = Array.from({ length: 49 }, (_, index) => ({ index }) as unknown as Blob);
  const work = new PictureWork(() => {});
  many.forEach((picture, i) => work.add(i, { picture, outline: outline(), solvePixels: 960 }));
  await new Promise((resolve) => setTimeout(resolve, 5));
  expect(read).toEqual([]); // The guide saw none of them yet.
  work.hurry();
  await vi.waitFor(() => expect(read).toHaveLength(25));
  expect(read.every((i) => i % 2 === 0)).toBe(true);
  const input = { pictures: many, sightings: [], outlines: many.map(() => outline()), solvePixels: 960 };
  const { features } = await work.finish(input, quit, () => {}, () => {}, (i) => i % 2 === 0 || i === 7);
  expect(read).toHaveLength(26);
  expect(features.flatMap((one, i) => (one && i % 2 ? [i] : []))).toEqual([7]);
  work.end();
});

it('looks at the last pictures before they have an outline, and reads and compares each as soon as it has one', async () => {
  const work = new PictureWork(() => {});
  const come = (i: number) => work.add(i, { picture: pictures[i], outline: outline(), solvePixels: 960 });
  [0, 1, 2].forEach(come);
  work.saw(2, {} as never);
  [3, 4].forEach((i) => work.expect(i, { picture: pictures[i], solvePixels: 960 }));
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect([...seen, ...read].sort()).toEqual([0, 1, 2]); // The camera needs the phone.
  work.hurry();
  await vi.waitFor(() => expect(seen).toEqual([3, 4]));
  given = [];
  come(3);
  await vi.waitFor(() => expect([...compared].sort()).toEqual(['0-1', '0-2', '0-3', '1-2', '1-3', '2-3']));
  come(4);
  await vi.waitFor(() => expect([...compared].sort()).toEqual(all.map((pair) => pair.join('-')).sort()));
  expect(given).toEqual([3, 4]);
  const kept: number[] = [];
  const { features, pairs } = await work.finish(inputOf(COUNT), quit, () => {}, (i) => kept.push(i));
  expect(features.map((found) => found!.room.look[0])).toEqual([0, 1, 2, 3, 4]);
  expect(await pairs.match(all)).toEqual(all);
  expect(kept).toEqual([3, 4]);
  expect(read).toHaveLength(COUNT);
  expect(compared).toHaveLength(all.length);
  expect(new Set(looked).size).toBe(looked.length);
  work.end();
});

it('never has more than two readers at once beside the outline model', async () => {
  const work = new PictureWork(() => {});
  const come = (i: number) => work.add(i, { picture: pictures[i], outline: outline(), solvePixels: 960 });
  [open, most, slow] = [0, 0, 0];
  work.saw(0, {} as never);
  come(0);
  await vi.waitFor(() => expect(slow).toBeUndefined()); // Busy with it.
  [1, 2, 3, 4].forEach((i) => work.expect(i, { picture: pictures[i], solvePixels: 960 }));
  work.hurry();
  [1, 2, 3, 4].forEach(come);
  await vi.waitFor(() => expect(read).toContain(4));
  letGo();
  await vi.waitFor(() => expect(new Set(read).size).toBe(COUNT));
  expect(most).toBe(2);
  work.end();
});

it('does not wait for outlines that never come', async () => {
  const work = new PictureWork(() => {});
  work.expect(4, { picture: pictures[4], solvePixels: 960 });
  work.hurry();
  await vi.waitFor(() => expect(seen).toEqual([4]));
  const { features } = await work.finish(inputOf(3), quit, () => {}, () => {});
  expect(features).toHaveLength(3);
  expect(features.every(Boolean)).toBe(true);
  work.end();
});

it('does not wait for the picture it is busy with before it reads the others', async () => {
  const work = new PictureWork(() => {});
  work.add(0, { picture: pictures[0], outline: outline(), solvePixels: 960 });
  slow = 0;
  work.saw(0, {} as never);
  const finished = work.finish({ pictures, sightings: [], outlines: pictures.map(() => outline()), solvePixels: 960 }, quit, () => {}, () => {});
  await vi.waitFor(() => expect([...read].sort()).toEqual([1, 2, 3, 4]));
  letGo();
  const { features } = await finished;
  expect(read).toHaveLength(COUNT);
  expect(read.at(-1)).toBe(0);
  expect(features.every(Boolean)).toBe(true);
});

it('is about something else when the outline of a picture it never read was corrected', async () => {
  const work = new PictureWork(() => {});
  const input = { pictures, sightings: [], outlines: pictures.map(() => outline()), solvePixels: 960 };
  pictures.forEach((picture, i) => work.add(i, { picture, outline: outline(), solvePixels: 960 }));
  await work.finish(input, quit, () => {}, () => {}, (i) => i % 2 === 0);
  expect(work.isAbout(input)).toBe(true);
  expect(work.isAbout({ ...input, outlines: input.outlines.map((one, i) => (i === 3 ? outline(200) : one)) })).toBe(false);
});

it('uses nothing that it hurried to read about another object', async () => {
  const work = new PictureWork(() => {});
  pictures.forEach((picture, i) => work.add(i, { picture, outline: outline(), solvePixels: 960 }));
  slow = 0;
  work.hurry();
  const finished = work.finish({ pictures, sightings: [], outlines: pictures.map(() => outline(200)), solvePixels: 960 }, quit, () => {}, () => {});
  await vi.waitFor(() => expect(slow).toBeUndefined());
  letGo();
  await finished;
  expect(read.filter((i) => i === 0)).toHaveLength(2);
});

it('stops reading on when the rest is asked for', async () => {
  const input = { pictures, sightings: [], outlines: pictures.map(() => outline()), solvePixels: 960 };
  const work = new PictureWork(() => {});
  await work.finish(input, quit, () => {}, () => {}, (i) => i % 2 === 0);
  slow = 3;
  work.readOn(input);
  await vi.waitFor(() => expect(slow).toBeUndefined());
  const finished = work.finish(input, quit, () => {}, () => {}, (i) => i !== 1);
  letGo();
  await finished;
  expect(read).toEqual([0, 2, 4, 3]);
  work.end();
});

it('does not wait for a picture that is of no use, and has it when it is asked for later', async () => {
  const work = new PictureWork(() => {});
  const input = { pictures, sightings: [], outlines: pictures.map(() => outline()), solvePixels: 960 };
  pictures.forEach((picture, i) => work.add(i, { picture, outline: outline(), solvePixels: 960 }));
  slow = 3;
  work.saw(COUNT - 1, {} as never);
  await vi.waitFor(() => expect(slow).toBeUndefined());
  expect(await work.before(input)).toBeUndefined();
  const half = await work.finish(input, quit, () => {}, () => {}, (i) => i % 2 === 0);
  expect(half.features.map(Boolean)).toEqual([true, false, true, false, true]);
  await half.pairs.match([[0, 2], [0, 4], [2, 4]]);
  letGo();
  const whole = await work.finish(input, quit, () => {}, () => {});
  expect(whole.features.map((found) => found!.room.look[0])).toEqual([0, 1, 2, 3, 4]);
  expect(await whole.pairs.match(all)).toEqual(all);
  expect([...read].sort()).toEqual([0, 1, 2, 3, 4]);
  expect(new Set(compared).size).toBe(compared.length);
  expect(new Set(looked).size).toBe(looked.length);
  work.end();
});

it('compares what is there while the last pictures are still being read', async () => {
  const work = new PictureWork(() => {});
  slow = 3;
  const finished = work.finish({ pictures, sightings: [], outlines: pictures.map(() => outline()), solvePixels: 960 }, quit, () => {}, () => {});
  await vi.waitFor(() => expect([...compared].sort()).toEqual(all.filter((pair) => !pair.includes(3)).map((pair) => pair.join('-')).sort()));
  letGo();
  const { pairs, compared: alike } = await finished;
  expect(await pairs.match(all)).toEqual(all);
  expect(compared).toHaveLength(all.length);
  expect([...looked].sort()).toEqual(all.map((pair) => pair.join(' ')).sort());
  expect((await alike)('object', 1, 3)).toEqual([{ a: 1, b: 3 }]);
});

it('reads every second picture first while filming, and then the newest, which show what was turned up last', async () => {
  const work = new PictureWork(() => {});
  pictures.forEach((picture, i) => work.add(i, { picture, outline: outline(), solvePixels: 960 }));
  work.saw(COUNT - 1, {} as never);
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(read).toEqual([0, 2, 4, 3, 1]);
});

it('knows enough of a long scan when half of it is read, also after a pause, but not without the motion sensor', async () => {
  const many = Array.from({ length: 50 }, (_, index) => ({ index }) as unknown as Blob);
  const hands = many.map(() => false);
  const start = () => {
    read = [];
    const work = new PictureWork(() => {});
    many.forEach((picture, i) => work.add(i, { picture, outline: outline(), solvePixels: 960 }));
    work.saw(49, {} as never);
    return work;
  };
  const felt = many.map((): Quaternion => [0, 0, 0, 1]);
  expect((await start().known(hands, felt))!.pictures).toHaveLength(50);
  expect(read).toEqual(many.map((_, i) => i).filter((i) => i % 2 === 0));
  expect((await start().known(hands, felt, [7]))!.pauses).toEqual([7]);
  expect(read).toHaveLength(25);
  expect(await start().known(hands, [])).not.toBeNull();
  expect(read).toHaveLength(50);
});

/** What is in storage, for as long as the test takes. */
function storage() {
  const readings = new Map<number, KeptPicture>();
  let pairs: KeptPairs | undefined;
  const keeper: Keeper = {
    picture: async (index) => readings.get(index),
    pairs: async () => pairs,
    savePicture: async (index, kept) => { readings.set(index, { version: 1, ...kept }); },
    savePairs: async (kept) => { pairs = { version: 1, ...kept }; },
  };
  return { readings, keeper };
}
const SOLVED = { cameras: [], focal: 700, width: 1, height: 1, lens: { k1: 0, k2: 0 }, points: [] };
const inputOf = (count: number, of = outline()) => ({ pictures: pictures.slice(0, count), sightings: [], outlines: pictures.slice(0, count).map(() => of), solvePixels: 960 });

/** A finished build of the first three pictures. */
async function built() {
  const stored = storage();
  const work = new PictureWork(() => {});
  work.keepIn(stored.keeper);
  const { pairs, features } = await work.finish(inputOf(3), quit, () => {}, () => {});
  await pairs.match([[0, 1], [0, 2], [1, 2]]);
  work.keepCameras({ ...SOLVED, features });
  await work.kept();
  work.end();
  [read, compared, looked] = [[], [], []];
  return stored;
}

it('reads and compares only the new pictures when a finished scan is filmed on', async () => {
  const { keeper } = await built();
  const work = new PictureWork(() => {});
  work.keepIn(keeper);
  pictures.forEach((picture, i) => work.add(i, { picture, outline: outline(), solvePixels: 960 }));
  work.saw(COUNT - 1, {} as never);
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(read).toEqual([4, 3]);
  expect(await work.before(inputOf(COUNT))).toEqual({ solved: SOLVED, used: new Set([0, 1, 2]), pictures: 3 });
  const { features, pairs, compared: alike } = await work.finish(inputOf(COUNT), quit, () => {}, () => {});
  expect(features.map((found) => found!.room.look[0])).toEqual([0, 1, 2, 3, 4]);
  expect(await pairs.match(all)).toEqual(all);
  expect(read).toEqual([4, 3]);
  expect(compared.filter((pair) => !/[34]/.test(pair))).toEqual([]);
  expect(looked.filter((pair) => !/[34]/.test(pair))).toEqual([]);
  expect((await alike)('object', 0, 2)).toEqual([{ a: 0, b: 2 }]);
  expect((await alike)('object', 2, 4)).toEqual([{ a: 2, b: 4 }]);
});

it('needs storage no longer for what it took from there, as that is cleared when it runs full', async () => {
  const { keeper, readings } = await built();
  let isThere = true;
  for (const [index, kept] of readings) {
    const { gray } = kept.features;
    const inStorage = { arrayBuffer: async () => { if (!isThere) throw new Error('gone'); return gray.arrayBuffer(); } } as Blob;
    readings.set(index, { ...kept, features: { ...kept.features, gray: inStorage } });
  }
  const work = new PictureWork(() => {});
  work.keepIn(keeper);
  expect(await work.before(inputOf(COUNT))).toMatchObject({ pictures: 3 });
  isThere = false;
  const { features } = await work.finish(inputOf(COUNT), quit, () => {}, () => {});
  expect(await Promise.all(features.map(async (found) => new Uint8Array(await found!.gray.arrayBuffer())[0]))).toEqual([0, 1, 2, 3, 4]);
});

it('knows them as well when the page was loaded anew and nothing was done while filming', async () => {
  const { keeper } = await built();
  const work = new PictureWork(() => {});
  work.keepIn(keeper);
  expect(await work.before(inputOf(COUNT))).toMatchObject({ pictures: 3 });
  const { pairs } = await work.finish(inputOf(COUNT), quit, () => {}, () => {});
  expect(await pairs.match(all)).toEqual(all);
  expect([...read].sort()).toEqual([3, 4]);
});

it('begins anew with another object, and when a picture was read again since', async () => {
  const { keeper, readings } = await built();
  const start = async (of = outline()) => {
    const work = new PictureWork(() => {});
    work.keepIn(keeper);
    expect(await work.before(inputOf(COUNT, of))).toBeUndefined();
    const { pairs } = await work.finish(inputOf(COUNT, of), quit, () => {}, () => {});
    expect(await pairs.match(all)).toEqual(all);
    expect(compared.length).toBe(new Set(compared).size);
    await work.kept();
  };
  const first = readings.get(0)!;
  readings.set(0, { ...first, id: 5 });
  await start();
  expect([...read].sort()).toEqual([3, 4]);
  // Between 1 and 2 nothing has changed.
  expect(compared).not.toContain('1-2');
  read = [];
  compared = [];
  await start(outline(200));
  expect([...read].sort()).toEqual([0, 1, 2, 3, 4]);
});

it('does everything itself when storage fails', async () => {
  const fail = async () => { throw new Error('no storage'); };
  const work = new PictureWork(() => {});
  work.keepIn({ picture: fail, pairs: fail, savePicture: fail, savePairs: fail });
  work.add(0, { picture: pictures[0], outline: outline(), solvePixels: 960 });
  work.saw(0, {} as never);
  expect(await work.before(inputOf(COUNT))).toBeUndefined();
  const { features } = await work.finish(inputOf(COUNT), quit, () => {}, () => {});
  expect(features.every(Boolean)).toBe(true);
  work.keepCameras({ ...SOLVED, features });
  await work.kept();
});

it('stops waiting for the pictures when it is told to, and goes on reading them', async () => {
  const work = new PictureWork(() => {});
  pictures.forEach((picture, i) => work.add(i, { picture, outline: outline(), solvePixels: 960 }));
  work.saw(COUNT - 1, {} as never);
  const stop = new AbortController();
  const known = work.known(pictures.map(() => false), [], undefined, stop.signal);
  stop.abort();
  expect(await known).toBeNull();
  expect(read.length).toBeLessThan(COUNT);
  const before = ended;
  work.goOnFilming();
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(ended).toBe(before);
  expect(read).toHaveLength(COUNT);
});
