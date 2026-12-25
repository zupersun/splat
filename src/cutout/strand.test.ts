import { describe, expect, it } from 'vitest';
import type { Answer, Prompt } from './findObject';
import { areaOf, boxAround, contains, GRID, WHOLE } from './masks';
import { addStrand, strandOn } from './strand';
import { boxIn, regionOf, type Region, type View } from './views';

type Rect = [left: number, top: number, right: number, bottom: number];
/** In pixels of the view. */
const outline = (...boxes: Rect[]) => Uint8Array.from({ length: GRID * GRID }, (_, i) => (boxes.some(([l, t, r, b]) => i % GRID >= l && i % GRID < r && i / GRID >= t && i / GRID < b) ? 255 : 0));
const carton: Rect = [90, 90, 170, 220];
const straw: Rect = [110, 35, 117, 90];
const plain = outline(carton);

describe('a thin part that sticks out of the object', () => {
  it('is a straw', () => {
    const strand = strandOn(outline(carton, straw), plain, WHOLE)!;
    expect(contains(strand, { x: 113 / GRID, y: 40 / GRID })).toBe(true);
    expect(areaOf(strand) * GRID ** 2).toBeGreaterThan(300);
    expect(contains(strand, { x: 0.5, y: 0.6 })).toBe(false);
  });

  it('is not something thin that was there already', () => {
    expect(strandOn(outline(carton, straw), outline(carton, straw), WHOLE)).toBeNull();
  });

  it('is not a cable that runs on past the edge of the picture', () => {
    expect(strandOn(outline(carton, [170, 100, 256, 106]), plain, WHOLE)).toBeNull();
    // The picture may end inside the view.
    expect(strandOn(outline(carton, [170, 100, 230, 106]), plain, { ...WHOLE, right: 230 / GRID })).toBeNull();
  });

  it('is not a cable that touches it with its middle, or lies along it', () => {
    expect(strandOn(outline(carton, [80, 60, 210, 66], [128, 66, 132, 90]), plain, WHOLE)).toBeNull();
    expect(strandOn(outline(carton, [178, 100, 184, 215], [170, 100, 184, 106]), plain, WHOLE)).toBeNull();
  });

  it('is not something apart from it, a finger, or a rough edge', () => {
    expect(strandOn(outline(carton, [200, 60, 206, 160]), plain, WHOLE)).toBeNull();
    expect(strandOn(outline(carton, [110, 30, 135, 90]), plain, WHOLE)).toBeNull();
    expect(strandOn(outline(carton, [110, 80, 117, 90]), plain, WHOLE)).toBeNull();
  });
});

describe('adding it to the object', () => {
  const full = outline(carton, straw);
  const object = { mask: plain, confidence: 0.98, area: areaOf(plain), prompt: { points: [{ x: 0.5, y: 0.6 }], box: boxAround(plain)! } };
  /** What the model says when asked for everything, and for the thin part alone. */
  const model = (whole: Answer, alone: Answer) => {
    const asked: Prompt[] = [];
    const ask = async (prompt: Prompt) => { asked.push(prompt); return prompt.points.every(({ y }) => y < 90 / GRID) ? alone : whole; };
    return { ask, asked };
  };
  const size = { width: 1080, height: 1920 };
  const near: View = { x: 0, y: 500, size: 1080 };
  const add = (ask: (prompt: Prompt) => Promise<Answer>, answers: Answer[]) => addStrand(() => ask, { found: object, view: near }, answers, size);
  const guess = [{ mask: plain, confidence: 0.98 }, { mask: full, confidence: 0.93 }];

  it('needs no more than two questions', async () => {
    const { ask, asked } = model({ mask: full, confidence: 0.96 }, { mask: outline(straw), confidence: 0.9 });
    const added = await add(ask, guess);
    expect(added?.found.mask).toBe(full);
    expect(added?.view).toBe(near);
    expect(asked).toHaveLength(2);
    expect(added?.found.prompt.box.top).toBeCloseTo(35 / GRID, 2);
  });

  it('takes the answer to the first even when that shows it a little differently', async () => {
    const blunt = outline(carton, straw, [100, 78, 127, 90]);
    const { ask } = model({ mask: blunt, confidence: 0.96 }, { mask: outline(straw), confidence: 0.9 });
    expect((await add(ask, guess))?.found.mask).toBe(blunt);
  });

  it('takes a wider view when it reaches out of this one, unless the picture ends there', async () => {
    const [body, long]: Region[] = [{ left: 380, top: 880, right: 720, bottom: 1430 }, { left: 465, top: 380, right: 495, bottom: 880 }];
    /** What a view shows of things in the picture. */
    const see = (view: View, ...things: Region[]) => outline(...things.map((thing) => { const box = boxIn(thing, view); return [box.left, box.top, box.right, box.bottom].map((v) => Math.round(v * GRID)) as Rect; }));
    const plain = see(near, body);
    const from = { found: { ...object, mask: plain, area: areaOf(plain), prompt: { ...object.prompt, box: boxAround(plain)! } }, view: near };
    const answers = [{ mask: see(near, body, long), confidence: 0.93 }];
    const askIn = (view: View) => async ({ box }: Prompt) => (box.right - box.left < 0.1 ? { mask: see(view, long), confidence: 0.9 } : { mask: see(view, body, long), confidence: 0.96 });
    const added = await addStrand(askIn, from, answers, size);
    expect(added!.view.size).toBeGreaterThan(near.size);
    expect(regionOf(boxAround(added!.found.mask)!, added!.view).top).toBeCloseTo(380, -1);
    const ends: Region = { ...long, top: 0 };
    const askWithout = (view: View) => async () => ({ mask: see(view, body, ends), confidence: 0.96 });
    expect(await addStrand(askWithout, from, [{ mask: see(near, body, ends), confidence: 0.93 }], size)).toBeNull();
  });

  it('does not take one that turns out to run on to the edge of the picture', async () => {
    const [seen, all] = [outline(carton, [170, 100, 235, 106]), outline(carton, [170, 100, 256, 106])];
    const ask = async ({ box }: Prompt) => (box.left > 0.5 ? { mask: outline([170, 100, 235, 106]), confidence: 0.9 } : { mask: all, confidence: 0.96 });
    expect(await add(ask, [{ mask: seen, confidence: 0.93 }])).toBeNull();
  });

  it('asks nothing when another answer shows it running on to the edge of the picture', async () => {
    const part: Rect = [170, 100, 235, 106];
    const { ask, asked } = model({ mask: outline(carton, part), confidence: 0.96 }, { mask: outline(part), confidence: 0.9 });
    const cable = { mask: outline(carton, [170, 100, 256, 106]), confidence: 0.9 };
    expect(await add(ask, [{ mask: outline(carton, part), confidence: 0.93 }, cable])).toBeNull();
    expect(asked).toHaveLength(0);
    // A cable on the other side says nothing about the straw.
    const straws = model({ mask: full, confidence: 0.96 }, { mask: outline(straw), confidence: 0.9 });
    expect(await add(straws.ask, [...guess, cable])).not.toBeNull();
  });

  it('asks nothing when no answer so far showed one', async () => {
    const { ask, asked } = model({ mask: full, confidence: 0.96 }, { mask: outline(straw), confidence: 0.9 });
    expect(await add(ask, guess.slice(0, 1))).toBeNull();
    expect(asked).toHaveLength(0);
  });

  it('does not take what the model sees as something larger, is unsure of, or does not see again', async () => {
    const cable = outline(straw, [20, 35, 240, 42]);
    const sure = { mask: full, confidence: 0.96 };
    expect(await add(model(sure, { mask: cable, confidence: 0.95 }).ask, guess)).toBeNull();
    expect(await add(model(sure, { mask: outline(straw), confidence: 0.7 }).ask, guess)).toBeNull();
    expect(await add(model({ mask: full, confidence: 0.88 }, { mask: outline(straw), confidence: 0.9 }).ask, guess)).toBeNull();
    expect(await add(model({ mask: plain, confidence: 0.98 }, { mask: outline(straw), confidence: 0.9 }).ask, guess)).toBeNull();
  });
});
