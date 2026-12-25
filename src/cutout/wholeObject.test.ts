import { expect, it } from 'vitest';
import type { Answer, Prompt } from './findObject';
import { areaOf, GRID } from './masks';
import { boxIn, regionOf, type Region, type View } from './views';
import { findWhole } from './wholeObject';

const picture = { width: 1080, height: 1920 };

interface Thing {
  places: Region[];
  /** How sure the model is of it, in a view of this many pixels. At 0 it does not see it. */
  sure: (view: number) => number;
}
const around = (places: Region[]): Region => ({
  left: Math.min(...places.map((p) => p.left)),
  top: Math.min(...places.map((p) => p.top)),
  right: Math.max(...places.map((p) => p.right)),
  bottom: Math.max(...places.map((p) => p.bottom)),
});
const overlap = (a: Region, b: Region) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
const area = (r: Region) => (r.right - r.left) * (r.bottom - r.top);

/** Answers with the thing whose box fits the question best, as far as the view reaches. */
function world(things: Thing[]) {
  const looks: number[] = [];
  const askIn = (view: View) => async ({ box }: Prompt): Promise<Answer> => {
    looks.push(view.size);
    const asked = regionOf(box, view);
    const fit = ({ places }: Thing) => overlap(around(places), asked) / (area(around(places)) + area(asked) - overlap(around(places), asked));
    const seen = things.filter(({ sure }) => sure(view.size) > 0);
    if (!seen.length) return { mask: new Uint8Array(GRID * GRID), confidence: 0 };
    const best = seen.reduce((a, b) => (fit(b) > fit(a) ? b : a));
    const mask = new Uint8Array(GRID * GRID);
    for (const place of best.places) {
      const { left, top, right, bottom } = boxIn(place, view);
      for (let y = Math.round(top * GRID); y < bottom * GRID; y++) mask.fill(255, y * GRID + Math.round(left * GRID), y * GRID + Math.round(right * GRID));
    }
    return { mask, confidence: best.sure(view.size) };
  };
  return { askIn, looks };
}
const box: Region = { left: 300, top: 800, right: 800, bottom: 1100 };
const paper: Region = { left: 450, top: 350, right: 650, bottom: 800 };
const tap = { x: 540 / 1080, y: 950 / 1920 };
const sizeOf = (pick: Awaited<ReturnType<typeof findWhole>>) => areaOf(pick!.found.mask) * pick!.view.size ** 2;

it('takes along what sticks out of the tapped part and out of the view close to the tap', async () => {
  const { askIn } = world([{ places: [box], sure: () => 0.95 }, { places: [box, paper], sure: (view) => (view > 1500 ? 0.94 : 0.97) }]);
  const pick = await findWhole(askIn, tap, picture);
  expect(sizeOf(pick) / (area(box) + area(paper))).toBeCloseTo(1, 1);
  // Not left with the coarse outline from the view of the whole picture.
  expect(pick!.view.size).toBeLessThan(1500);
});

it('leaves out what only touches the object, when the model is less sure of the two together', async () => {
  const cup: Region = { left: 700, top: 650, right: 830, bottom: 800 };
  const { askIn } = world([{ places: [box], sure: (view) => (view > 1500 ? 0.94 : 0.99) }, { places: [box, cup], sure: (view) => (view > 1500 ? 0.97 : 0.965) }]);
  expect(sizeOf(await findWhole(askIn, tap, picture)) / area(box)).toBeCloseTo(1, 1);
});

it('leaves out what is no longer there up close', async () => {
  const { askIn } = world([{ places: [box], sure: (view) => (view > 1500 ? 0.9 : 0.96) }, { places: [box, paper], sure: (view) => (view > 1500 ? 0.99 : 0) }]);
  expect(sizeOf(await findWhole(askIn, tap, picture)) / area(box)).toBeCloseTo(1, 1);
});

it('does not swap an outline for a smaller one, however sure the model is', async () => {
  const most = { ...box, right: 770 };
  const { askIn } = world([{ places: [box], sure: (view) => (view > 1500 ? 0 : 0.95) }, { places: [most], sure: (view) => (view > 1000 && view < 1500 ? 0 : 0.99) }]);
  expect(sizeOf(await findWhole(askIn, tap, picture)) / area(box)).toBeGreaterThan(0.98);
});

it('uses the whole picture when nothing convincing is near the tap', async () => {
  const huge: Region = { left: 100, top: 100, right: 700, bottom: 1500 };
  const { askIn } = world([{ places: [huge], sure: (view) => (view > 1500 ? 0.98 : 0.5) }]);
  expect(sizeOf(await findWhole(askIn, { x: 0.4, y: 0.4 }, picture)) / area(huge)).toBeCloseTo(1, 1);
});

it('does not ask the same twice when the picture is square', async () => {
  const { askIn, looks } = world([{ places: [{ left: 300, top: 300, right: 700, bottom: 700 }], sure: () => 0.98 }]);
  await findWhole(askIn, { x: 0.5, y: 0.5 }, { width: 1000, height: 1000 });
  expect(looks.length).toBeLessThan(20);
});
