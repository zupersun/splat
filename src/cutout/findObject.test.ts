import { describe, expect, it } from 'vitest';
import { correct, findAgain, findObject, findRest, shown, type Answer, type Prompt } from './findObject';
import { contains, GRID, type Box } from './masks';

interface Thing { left: number; top: number; right: number; bottom: number; confidence: number }

function filled({ left, top, right, bottom }: Thing): Uint8Array {
  const mask = new Uint8Array(GRID * GRID);
  for (let y = Math.round(top * GRID); y < bottom * GRID; y++) mask.fill(255, y * GRID + Math.round(left * GRID), y * GRID + Math.round(right * GRID));
  return mask;
}
/** Behaves like the model: answers with the thing whose outline fits the box best. */
const scene = (...things: Thing[]) => async ({ box }: Prompt): Promise<Answer> => {
  const fit = (t: Thing) => {
    const w = Math.min(t.right, box.right) - Math.max(t.left, box.left);
    const h = Math.min(t.bottom, box.bottom) - Math.max(t.top, box.top);
    const shared = Math.max(0, w) * Math.max(0, h);
    return shared / ((t.right - t.left) * (t.bottom - t.top) + (box.right - box.left) * (box.bottom - box.top) - shared);
  };
  const best = things.reduce((a, b) => (fit(b) > fit(a) ? b : a));
  return { mask: filled(best), confidence: best.confidence };
};

const cube = { left: 0.3, top: 0.3, right: 0.7, bottom: 0.7, confidence: 0.99 };
const sticker = { left: 0.45, top: 0.45, right: 0.57, bottom: 0.57, confidence: 0.97 };
const table = { left: 0, top: 0, right: 1, bottom: 1, confidence: 0.98 };
const withShadow = { left: 0.3, top: 0.3, right: 0.78, bottom: 0.72, confidence: 0.96 };

it('takes the whole object, not the sticker that was tapped', async () => {
  const found = await findObject(scene(sticker, cube, table), { x: 0.5, y: 0.5 });
  expect(found?.mask).toEqual(filled(cube));
});

it('does not take the table, however sure the model is', async () => {
  const found = await findObject(scene(cube, table), { x: 0.35, y: 0.65 });
  expect(found?.mask).toEqual(filled(cube));
});

it('prefers the object over the object with its shadow', async () => {
  const found = await findObject(scene(sticker, cube, withShadow, table), { x: 0.5, y: 0.5 });
  expect(found?.mask).toEqual(filled(cube));
});

it('takes the mug with its handle when the model is about as sure of it as of the mug without', async () => {
  const body = { left: 0.3, top: 0.3, right: 0.6, bottom: 0.7, confidence: 0.986 };
  const mug = { ...body, right: 0.65, confidence: 0.979 };
  const found = await findObject(scene(body, mug, table), { x: 0.45, y: 0.5 });
  expect(found?.mask).toEqual(filled(mug));
});

it('finds the rest of a part on the side where it sticks out, and asks about nothing smaller', async () => {
  const part = { left: 0.3, top: 0.5, right: 0.7, bottom: 0.7, confidence: 0.98 };
  const whole = { ...part, top: 0.35, confidence: 0.97 };
  const asked: Prompt[] = [];
  const model = scene(sticker, part, whole, table);
  const found = await findObject((prompt) => (asked.push(prompt), model(prompt)), { x: 0.5, y: 0.6 }, undefined, part);
  expect(found?.mask).toEqual(filled(whole));
  expect(Math.min(...asked.map(({ box }) => box.right - box.left))).toBeGreaterThan(0.39);
});

it('shows the end of a thin object that lies apart, but no specks', () => {
  const [arm, tip, speck]: Thing[] = [{ left: 0.1, top: 0.5, right: 0.9, bottom: 0.52, confidence: 1 }, { left: 0.92, top: 0.5, right: 0.95, bottom: 0.52, confidence: 1 }, { left: 0.1, top: 0.1, right: 0.11, bottom: 0.11, confidence: 1 }];
  const all = filled(arm).map((value, i) => Math.max(value, filled(tip)[i], filled(speck)[i]));
  const place = ({ left, right, top, bottom }: Box) => ({ x: (left + right) / 2, y: (top + bottom) / 2 });
  expect([arm, tip, speck].map((part) => contains(shown(all, 'all'), place(part)))).toEqual([true, true, false]);
  expect([arm, tip, speck].map((part) => contains(shown(all), place(part)))).toEqual([true, false, false]);
});

it('finds an object that was tapped near its corner', async () => {
  const found = await findObject(scene({ ...sticker, left: 0.3, right: 0.4, top: 0.3, bottom: 0.4 }, cube, table), { x: 0.33, y: 0.33 });
  expect(found?.mask).toEqual(filled(cube));
});

it('says so when there is nothing at the tap', async () => {
  expect(await findObject(scene(table), { x: 0.5, y: 0.5 })).toBeNull();
});

it('does not take something else along that lies apart from the object', async () => {
  const both = filled(cube);
  for (let y = 10; y < 40; y++) both.fill(255, y * 256 + 60, y * 256 + 200);
  const found = await findObject(async (prompt) => {
    const answer = await scene(cube, table)(prompt);
    return answer.confidence > 0.9 && prompt.box.top < 0.2 ? { mask: both, confidence: 0.99 } : answer;
  }, { x: 0.5, y: 0.5 });
  expect(found?.mask).toEqual(filled(cube));
});

describe('correcting an outline with another tap', () => {
  const spine = { left: 0.3, top: 0.3, right: 0.4, bottom: 0.7, confidence: 0.97 };
  const box = { ...spine, right: 0.7, confidence: 0.98 };
  const pad = { left: 0.7, top: 0.3, right: 0.9, bottom: 0.4, confidence: 0.97 };
  const answer = (thing: Thing) => ({ mask: filled(thing), confidence: thing.confidence });
  const both = answer(box).mask.map((v, i) => v || filled(pad)[i]);

  it('adds the part that was missing', async () => {
    expect((await correct(scene(spine, box, table), answer(spine), { x: 0.6, y: 0.5 }))?.mask).toEqual(filled(box));
  });

  it('adds a thin part when the finger lands just beside it', async () => {
    const mug = { ...box, right: 0.72 };
    expect((await correct(scene(box, mug, table), answer(box), { x: 0.74, y: 0.5 }))?.mask).toEqual(filled(mug));
  });

  it('takes away what does not belong, and remembers what it was', async () => {
    const fixed = await correct(scene(box, pad, table), { mask: both, confidence: 0.96 }, { x: 0.8, y: 0.35 });
    expect(fixed?.mask).toEqual(filled(box));
    expect(fixed?.prompt.not).toEqual([{ x: 0.8, y: 0.35 }]);
  });

  it('does not trade the object for the part that was tapped', async () => {
    expect(await correct(scene(spine, pad, table), answer(spine), { x: 0.8, y: 0.35 })).toBeNull();
  });

  it('does not take the table along', async () => {
    expect(await correct(scene(box, table), answer(box), { x: 0.1, y: 0.9 })).toBeNull();
  });

  it('does not undo an earlier correction', async () => {
    const lid = { left: 0.3, top: 0.2, right: 0.7, bottom: 0.3, confidence: 0.97 };
    const covered = { ...box, top: 0.2, confidence: 0.98 };
    const all = { left: 0.3, top: 0.2, right: 0.9, bottom: 0.7, confidence: 0.99 };
    const world = scene(box, lid, covered, all, pad, table);
    const gone = { x: 0.8, y: 0.35 };
    // Without knowing what was taken off, the surest answer has it back.
    expect((await correct(world, answer(box), { x: 0.5, y: 0.25 }))?.mask[Math.floor(gone.y * GRID) * GRID + Math.floor(gone.x * GRID)]).toBe(255);
    const fixed = await correct(world, answer(box), { x: 0.5, y: 0.25 }, { added: [], removed: [gone] });
    expect(fixed?.mask).toEqual(filled(covered));
  });

  it('does not add something that the model is unsure of, unless the object was unsure too', async () => {
    const smear = { ...box, right: 0.8, confidence: 0.87 };
    const tap = { x: 0.76, y: 0.5 };
    expect(await correct(scene(box, smear, table), answer(box), tap)).toBeNull();
    expect((await correct(scene(box, smear, table), { ...answer(box), confidence: 0.85 }, tap))?.mask).toEqual(filled(smear));
  });

  it('does not add the table when it is tapped by mistake', async () => {
    const wide = { left: 0, top: 0.2, right: 1, bottom: 0.72, confidence: 0.99 };
    expect(await correct(scene(box, wide), answer(box), { x: 0.05, y: 0.25 })).toBeNull();
  });

  it('knows the object again in a wider view', async () => {
    const small = { left: 0.4, top: 0.4, right: 0.5, bottom: 0.55, confidence: 0.98 };
    const object = { ...answer(small), area: 0.015, prompt: { points: [{ x: 0.45, y: 0.5 }], box: small } };
    const half = ({ left, top, right, bottom, confidence }: Thing) => ({ left: left / 2 + 0.25, top: top / 2 + 0.25, right: right / 2 + 0.25, bottom: bottom / 2 + 0.25, confidence });
    const place = ({ x, y }: { x: number; y: number }) => ({ x: x / 2 + 0.25, y: y / 2 + 0.25 });
    expect((await findAgain(scene(half(small), table), object, place, half(small)))?.mask).toEqual(filled(half(small)));
    expect(await findAgain(scene(table), object, place, half(small))).toBeNull();
  });

  it('adds a thin part even when it takes what is behind it for the part', async () => {
    const screen = { left: 0.35, top: 0, right: 0.9, bottom: 0.28, confidence: 0.99 };
    const straw = { ...box, top: 0.1, confidence: 0.98 };
    const all = { ...screen, left: 0.3, bottom: 0.7, confidence: 0.97 };
    // A tap on the straw gives the screen, and a box that holds the screen gives everything in there.
    const ask = async ({ points, box: { top, right, bottom } }: Prompt) => answer(bottom < 0.65 || points.length === 1 ? screen : top < 0.08 || right > 0.75 ? all : straw);
    const fixed = await correct(ask, answer(box), { x: 0.5, y: 0.12 });
    expect(fixed?.mask).toEqual(filled(straw));
  });

  it('goes on past the edge of the old view', async () => {
    const [cut, whole] = [{ left: 0.3, top: 0.2, right: 0.6, bottom: 0.7, confidence: 0.97 }, { left: 0.3, top: 0.16, right: 0.6, bottom: 0.7, confidence: 0.96 }];
    const object = { ...answer(cut), area: 0.15, prompt: { points: [{ x: 0.45, y: 0.5 }], box: cut } };
    // The model only sees the end when the box leaves room for it.
    const ask = async (prompt: Prompt) => answer(prompt.box.top < 0.19 ? whole : cut);
    expect((await findRest(ask, object, (p) => p, cut))?.mask).toEqual(filled(whole));
    expect((await findRest(async () => answer(cut), object, (p) => p, cut))?.mask).toEqual(filled(cut));
  });

  it('still points at the tapped part after several things were taken off', async () => {
    const lid = { left: 0.3, top: 0.2, right: 0.7, bottom: 0.3, confidence: 0.97 };
    const tap = { x: 0.5, y: 0.25 };
    const world = scene(box, lid, pad, table);
    const asked: Prompt[] = [];
    const removed = [0.1, 0.5, 0.9].map((y) => ({ x: 0.05, y }));
    await correct((prompt) => { asked.push(prompt); return world(prompt); }, answer(box), tap, { added: [], removed });
    const whole = asked.filter(({ not }) => not?.length === 3);
    expect(whole.some(({ points }) => points.some(({ y }) => y < 0.3) && points.some(({ y }) => y > 0.3))).toBe(true);
    expect(Math.max(...asked.map(({ points, not }) => points.length + (not?.length ?? 0)))).toBeLessThanOrEqual(6);
  });
});

/** Two rings of bars and nothing else, or that with the second ring. */
const frame = (rings: number) => {
  const mask = new Uint8Array(GRID * GRID);
  for (let i = 0; i < mask.length; i++) {
    const [x, y] = [i % GRID, Math.floor(i / GRID)];
    for (let k = 0; k < rings; k++) {
      const [u, v] = [x - 30 - k * 90, y - 90];
      if (u >= 0 && v >= 0 && u < 94 && v < 70 && Math.min(u, v, 93 - u, 69 - v) < 4) mask[i] = 255;
    }
  }
  return mask;
};
it('accepts a part of something thin all over although the model is less sure of it, but not with the table inside', async () => {
  const tap = { x: 211 / GRID, y: 125 / GRID };
  const full = frame(2);
  const filled = full.map((v, i) => (i % GRID >= 30 && i % GRID < 214 && i / GRID >= 90 && i / GRID < 160 ? 255 : v));
  const answering = (mask: Uint8Array, confidence: number) => async (prompt: Prompt) => (prompt.points.length > 1 || prompt.box.right - prompt.box.left > 0.65 ? { mask, confidence } : { mask: new Uint8Array(GRID * GRID), confidence: 0 });
  const object = { mask: frame(1), confidence: 0.93 };
  expect((await correct(answering(full, 0.86), object, tap))?.mask).toBe(full);
  expect(await correct(answering(filled, 0.86), object, tap)).toBeNull();
});
