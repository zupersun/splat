import { expect, it } from 'vitest';
import type { Portrait } from '../capture/portrait';
import type { Picked } from './engine';
import type { Eyes, Seen } from './followObject';
import { boxAround, GRID, type Box } from './masks';
import { SecondLook } from './secondLook';
import { moved } from './views';

const size = { width: 1080, height: 1920 };
const view = { x: 0, y: 400, size: 1080 };
/** A block that is `wide` of the view, and as high as half of it. */
const block = (wide: number, left = 0.2): Uint8Array =>
  Uint8Array.from({ length: GRID * GRID }, (_, i) => {
    const [x, y] = [(i % GRID) / GRID, Math.floor(i / GRID) / GRID];
    return x >= left && x < left + wide && y >= 0.25 && y < 0.75 ? 255 : 0;
  });
const seen = (wide: number, left?: number): Seen => ({ mask: block(wide, left), view, confidence: 0.95, visible: true });
/** Two that are the same are alike, any others are not. */
const looks = (kind: number): Portrait => {
  const filled = new Uint8Array(400);
  filled.fill(255, kind * 40, kind * 40 + 40);
  return { filled, colours: new Uint8Array(1200).fill(100) };
};

/** A model that sees something `wide` in each picture, the last one also in all after it. */
function model(...answers: { wide: number; left?: number; confidence?: number }[]) {
  const asked: number[] = [];
  const eyes: Pick<Eyes, 'start'> = {
    async start(picture, where) {
      if (asked.at(-1) !== picture) asked.push(picture);
      const { wide, left, confidence = 0.95 } = answers[Math.min(asked.length, answers.length) - 1];
      return { mask: moved(block(wide, left), view, where), view: where, confidence, visible: true };
    },
  };
  return { eyes, asked };
}
/** What it looks like in each picture, 0 for the hand that turns it over, and how wide the outline is that was followed. */
async function film(eyes: Pick<Eyes, 'start'>, kinds: number[], wide = (i: number): number => (i < 2 ? 0.4 : 0.2), look = same): Promise<(Picked | null)[]> {
  const again = new SecondLook(eyes, size);
  const out: (Picked | null)[] = [];
  for (const [i, kind] of kinds.entries()) out.push(await again.after(i, seen(wide(i)), looks(kind), look(i)));
  return out;
}
/** What the answers look like: all the same. */
const same = (_index: number) => async () => looks(5);
const pictures = (found: (Picked | null)[]) => found.flatMap((one) => one?.picture ?? []);

it('never asks while nobody touches the object', async () => {
  const { eyes, asked } = model({ wide: 0.4 });
  expect(pictures(await film(eyes, [1, 1, 1, 1]))).toEqual([]);
  expect(asked).toEqual([]);
});

it('finds all of a toy again that had lost its hood while it was turned over', async () => {
  const { eyes, asked } = model({ wide: 0.4 }, { wide: 0.41 });
  // Once it lies still, and in two pictures, in case the first showed a hand.
  expect(pictures(await film(eyes, [1, 1, 0, 2, 2, 2, 2]))).toEqual([5]);
  expect(asked).toEqual([4, 5]);
});

it('takes no hand along that leaves', async () => {
  const { eyes, asked } = model({ wide: 0.45 }, { wide: 0.2 });
  expect(pictures(await film(eyes, [1, 1, 0, 2, 2, 2, 2, 2, 2, 2]))).toEqual([]);
  expect(asked.length).toBeLessThan(6);
});

it('takes nothing along that makes it larger than it was before the turn', async () => {
  // A hand that rests on a pouch, which was followed as a whole.
  const { eyes } = model({ wide: 0.6 });
  expect(pictures(await film(eyes, [1, 1, 0, 2, 2, 2, 2]))).toEqual([]);
});

it('looks for nothing when hardly anything of its size is gone', async () => {
  // A laptop behind a pouch, twice the same and just as sure as a lost hood would be.
  const { eyes, asked } = model({ wide: 0.45 });
  expect(pictures(await film(eyes, [1, 1, 0, 2, 2, 2, 2], (i) => (i < 2 ? 0.4 : 0.32)))).toEqual([]);
  expect(asked).toEqual([]);
});

it('takes no piece of the table along, which looks different in every picture', async () => {
  const { eyes } = model({ wide: 0.4 });
  expect(pictures(await film(eyes, [1, 1, 0, 2, 2, 2, 2, 2], undefined, (index) => async () => looks(index)))).toEqual([]);
});

it('asks once more with a box that fits, because the first ones are only guesses', async () => {
  const eyes: Pick<Eyes, 'start'> = {
    async start(_, where, { box }) {
      const mask = moved(block(0.4), view, where);
      const fits = Object.entries(boxAround(mask)!).every(([side, at]) => Math.abs(box[side as keyof Box] - at) < 0.02);
      return { mask, view: where, confidence: fits ? 0.96 : 0.8, visible: true };
    },
  };
  expect(pictures(await film(eyes, [1, 1, 0, 2, 2, 2]))).toEqual([5]);
});

it('goes on as before when the answer is no better', async () => {
  for (const answer of [{ wide: 0.2 }, { wide: 0.4, confidence: 0.8 }, { wide: 0.4, left: 0.35 }]) {
    expect(pictures(await film(model(answer).eyes, [1, 1, 0, 2, 2, 2, 2, 2]))).toEqual([]);
  }
});

it('asks again after every turn', async () => {
  const { eyes, asked } = model({ wide: 0.2 });
  await film(eyes, [1, 1, 0, 2, 2, 2, 2, 2, 2, 0, 3, 3, 3], (i) => (i < 2 ? 0.4 : i < 9 ? 0.2 : 0.1));
  expect(asked.some((picture) => picture > 9)).toBe(true);
});

it('asks as well when the object was out of the picture', async () => {
  const { eyes, asked } = model({ wide: 0.4 });
  const again = new SecondLook(eyes, size);
  for (const i of [0, 1]) await again.after(i, seen(0.4), looks(1), same(i));
  await again.after(2, null, null, same(2));
  for (const i of [3, 4]) await again.after(i, seen(0.2), looks(1), same(i));
  expect(asked).toEqual([4]);
});

it('knows after a pause that the object had just been turned', async () => {
  const { eyes, asked } = model({ wide: 0.4 });
  const again = new SecondLook(eyes, size);
  again.resume([1, 1, 0, 2].map((kind) => ({ portrait: looks(kind), share: kind === 1 ? 0.2 : 0.1 })));
  await again.after(9, seen(0.2), looks(2), same(9));
  expect(asked).toEqual([9]);
});
