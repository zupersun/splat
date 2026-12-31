import { describe, expect, it } from 'vitest';
import { inTurn, mostThatFit, pairsToStart, startAgain, TRIES, type Outcome } from './starts';

const outcome = (placed: number, medErr = 1): Outcome => ({ cams: Array.from({ length: placed }), points: Array.from({ length: 100 }), medErr });

/** Answers the quick tries with these in turn, and remembers what was asked. */
function solver(quick: (Outcome | null)[], thorough = (found: Outcome | null) => found) {
  const asked: { lens: number; start: number; thorough: boolean }[] = [];
  const found = new Map<string, Outcome | null>();
  const run = async (lens: number, start: number, isThorough: boolean) => {
    asked.push({ lens, start, thorough: isThorough });
    const key = `${lens} ${start}`;
    if (isThorough) return thorough(found.get(key) ?? null);
    found.set(key, quick[found.size] ?? null);
    return found.get(key)!;
  };
  return { asked, run };
}

describe('startAgain', () => {
  it('stops at the first start that places enough pictures', async () => {
    const good = outcome(20);
    const { asked, run } = solver([outcome(9), good, outcome(30)]);
    expect(await startAgain(run, outcome(8), 30)).toBe(good);
    expect(asked.map(({ thorough }) => thorough)).toEqual([false, false, true]);
    expect(asked[2]).toMatchObject(TRIES[1]);
  });

  it('takes the one that placed the most when none places enough', async () => {
    const most = outcome(16);
    const { asked, run } = solver([outcome(9), most, outcome(12), null]);
    expect(await startAgain(run, outcome(8), 30)).toBe(most);
    expect(asked).toHaveLength(TRIES.length + 1);
  });

  it('prefers the smaller error among those that placed as many', async () => {
    const closer = outcome(12, 0.6);
    const { run } = solver([outcome(12, 0.9), closer]);
    expect(await startAgain(run, null, 30)).toBe(closer);
  });

  it('keeps what was there when no start places more', async () => {
    const first = outcome(16);
    const { asked, run } = solver([outcome(16), outcome(9), null, null]);
    expect(await startAgain(run, first, 30)).toBe(first);
    expect(asked.every(({ thorough }) => !thorough)).toBe(true);
  });

  it('keeps what was there when the thorough solve loses pictures again', async () => {
    const first = outcome(14);
    const { run } = solver([outcome(20)], () => outcome(9));
    expect(await startAgain(run, first, 30)).toBe(first);
  });

  it('stops as soon as it placed as many as the search before it, if that was half', async () => {
    const asBefore = outcome(18);
    const { asked, run } = solver([outcome(9), asBefore, outcome(18), outcome(18)]);
    expect(await startAgain(run, null, 36, 18)).toBe(asBefore);
    expect(asked).toHaveLength(3);
    // Then it need not begin.
    const none = solver([outcome(30)]);
    expect(await startAgain(none.run, asBefore, 36, 18)).toBe(asBefore);
    expect(none.asked).toHaveLength(0);
  });

  it('does not take a search that went badly for all there is', async () => {
    const good = outcome(34);
    const { run } = solver([outcome(14), outcome(14), good]);
    expect(await startAgain(run, outcome(14), 36, 14)).toBe(good);
  });

  it('does not begin when hardly any other picture has something in common with those that were placed', async () => {
    const { asked, run } = solver([outcome(17)]);
    const first = outcome(15);
    expect(await startAgain(run, first, 30, Infinity, 16)).toBe(first);
    expect(asked).toHaveLength(0);
  });

  it('gives nothing when nothing was found', async () => {
    const { run } = solver([]);
    expect(await startAgain(run, null, 30)).toBeNull();
  });
});

it('tries other pairs when all of the first ones show the same view, and only then', () => {
  // Pictures 30 to 39 are of one view. Before that, neighbours share fewer points.
  const all = Array.from({ length: 40 }, (_, j) => Array.from({ length: j }, (_, i) => ({ i, j, c: i >= 30 ? 900 : 200 - 5 * (j - i) }))).flat();
  const shortlist = all.filter(({ i }) => i >= 30);
  const triedWhen = (isOfUse: (pair: { i: number; j: number }) => boolean) => {
    const [tried, found]: [typeof all, typeof all] = [[], []];
    for (const pair of pairsToStart(shortlist, all, found)) {
      tried.push(pair);
      if (isOfUse(pair)) found.push(pair);
    }
    return { tried, found };
  };
  expect(triedWhen(({ i, j }) => i === 30 && j === 39).tried).toEqual(shortlist);
  expect(triedWhen(({ i, j }) => i < 30 && j - i > 3).found.length).toBeGreaterThan(0);
  expect(triedWhen(() => false).tried).toHaveLength(all.length);
});

/** A place in the room, by the pictures it was seen in. */
const track = (...pictures: number[]) => ({ obs: pictures.map((img) => ({ img })) });
/** Neighbours in a row of pictures share so many places, each seen in three of them. */
const row = (from: number, to: number, shared: number) => Array.from({ length: to - from - 2 }, (_, k) => Array.from({ length: shared }, () => track(from + k, from + k + 1, from + k + 2))).flat();

describe('mostThatFit', () => {
  it('counts the pictures that some start could place at most', () => {
    // Two parts with nothing in common.
    const tracks = [...row(0, 12, 40), ...row(12, 20, 40)];
    expect(mostThatFit(tracks, 20, [3, 4, 5])).toBe(12);
    expect(mostThatFit(tracks, 20, [14, 15, 16])).toBe(12);
    // Nobody knows before anything was placed.
    expect(mostThatFit(tracks, 20, [])).toBe(20);
  });

  it('leaves out what the solver itself added to the places', () => {
    const tracks = row(0, 12, 40).map((one) => ({ obs: [...one.obs, { img: 15 }], n0: 3 }));
    expect(mostThatFit(tracks, 16, [3, 4])).toBe(12);
  });
});

describe('inTurn', () => {
  const start = (i: number, j: number, score: number) => ({ p: { i, j }, score });

  it('goes by the score where all hangs together', () => {
    const starts = [start(4, 6, 1), start(8, 10, 3), start(1, 2, 2)];
    expect(inTurn(starts, row(0, 12, 40), 12).map(({ score }) => score)).toEqual([3, 2, 1]);
  });

  it('begins in the largest part, and takes the next from another one', () => {
    // A few places hold the parts together.
    const tracks = [...row(0, 8, 60), ...row(8, 20, 60), ...Array.from({ length: 12 }, () => track(6, 7, 8, 9))];
    const starts = [start(1, 2, 9), start(2, 3, 8), start(10, 12, 5), start(12, 13, 4)];
    expect(inTurn(starts, tracks, 20).map(({ score }) => score)).toEqual([5, 9, 4, 8]);
  });
});
