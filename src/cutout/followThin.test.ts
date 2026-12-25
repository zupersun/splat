import { expect, it } from 'vitest';
import type { Prompt } from './findObject';
import type { Eyes, Seen, Start } from './followObject';
import { ThinFollower } from './followThin';
import { boxAround, GRID } from './masks';
import { boxIn, longSide, paste, regionOf, type Region, type View } from './views';

const picture = { width: 1080, height: 1920 };
const BAR = 24;

/** Glasses, more or less: a rectangle of thin bars, 600 by 300, with one bar in the middle. */
const at = (left: number, top: number, wide = 600): Region => ({ left, top, right: left + wide, bottom: top + 300 });
const start: Start = { picture: 0, view: { x: 0, y: 500, size: 1080 }, prompt: { points: [], box: boxIn(at(200, 900), { x: 0, y: 500, size: 1080 }) }, thin: 'all' };

interface Quirks {
  /** In these pictures the first answer to a box is half of it. */
  halfFirst?: number[];
  /** In these pictures it takes everything inside the box. */
  fills?: number[];
}
/** Outlines the frame, but the way the model does: well when asked with a box in a close view, and otherwise with the table inside it. */
function world(places: (Region | null)[], { halfFirst = [], fills = [] }: Quirks = {}) {
  const calls: string[] = [];
  const asked = new Map<number, number>();
  const draw = (index: number, view: View, only: number, full: boolean): Seen => {
    const place = places[index];
    const mask = new Uint8Array(GRID * GRID);
    if (!place) return { mask, view, confidence: 0, visible: false };
    const middle = (place.left + place.right) / 2;
    for (let i = 0; i < mask.length; i++) {
      const x = view.x + ((i % GRID) + 0.5) * (view.size / GRID);
      const y = view.y + (Math.floor(i / GRID) + 0.5) * (view.size / GRID);
      if (x < place.left || x > place.left + (place.right - place.left) * only || y < place.top || y > place.bottom) continue;
      const bar = Math.min(x - place.left, place.right - x, y - place.top, place.bottom - y, Math.abs(x - middle)) < BAR;
      if (full || bar) mask[i] = 255;
    }
    return { mask, view, confidence: 0.85, visible: true };
  };
  const eyes: Eyes = {
    async start(index, view, { box }: Prompt) {
      calls.push(`start ${index}`);
      const times = (asked.get(index) ?? 0) + 1;
      asked.set(index, times);
      const close = view.size < 1.6 * longSide(regionOf(box, view)) || index === 0;
      return draw(index, view, halfFirst.includes(index) && times === 1 ? 0.5 : 1, fills.includes(index) || !close);
    },
    async follow(index, view) {
      calls.push(`follow ${index}`);
      return draw(index, view, 1, false);
    },
  };
  return { eyes, calls };
}
const widthOf = (seen: Seen | null) => (seen ? (({ left, right }) => right - left)(regionOf(boxAround(seen.mask)!, seen.view)) : 0);
async function follow(places: (Region | null)[], quirks?: Quirks) {
  const { eyes, calls } = world(places, quirks);
  const follower = new ThinFollower(eyes, picture, start);
  await follower.begin();
  const seen: (Seen | null)[] = [];
  for (let i = 1; i < places.length; i++) seen.push(await follower.next(i));
  return { seen, calls, follower };
}

it('asks about every picture afresh, with the box from the picture before', async () => {
  const { seen, calls } = await follow([at(200, 900), at(230, 920), at(260, 900)]);
  for (const one of seen) expect(widthOf(one)).toBeCloseTo(600, -1.3);
  expect(calls).toEqual(['start 0', 'follow 1', 'start 1', 'follow 2', 'start 2']);
});

it('asks with a larger box when a part seems to be missing', async () => {
  const { seen, calls } = await follow([at(200, 900), at(200, 900), at(200, 900)], { halfFirst: [1] });
  expect(widthOf(seen[0])).toBeCloseTo(600, -1.3);
  expect(calls).toEqual(['start 0', 'follow 1', 'start 1', 'start 1', 'follow 2', 'start 2']);
});

it('gives no outline when the table comes along, and goes on from the last good picture', async () => {
  const { seen, calls } = await follow([at(200, 900), at(200, 900), at(200, 900), at(200, 900)], { fills: [2] });
  expect(seen.map((one) => one !== null)).toEqual([true, false, true]);
  expect(calls.slice(-3)).toEqual(['start 1', 'follow 3', 'start 3']);
});

it('looks further around when it jumped', async () => {
  const { seen } = await follow([at(200, 900), at(200, 900), at(200, 1500)]);
  expect(widthOf(seen[1])).toBeCloseTo(600, -1.3);
});

it('finds it again after it was out of the picture', async () => {
  const { seen } = await follow([at(200, 900), at(200, 900), null, null, at(260, 1000)]);
  expect(seen.map((one) => one !== null)).toEqual([true, false, false, true]);
});

it('goes on after a question, and after an outline that an earlier page made', async () => {
  const places = [at(200, 900), at(230, 920), at(260, 900)];
  const { eyes, calls } = world(places);
  const follower = new ThinFollower(eyes, picture, start);
  await follower.begin();
  const seen = (await follower.next(1))!;
  follower.interrupt();
  calls.length = 0;
  expect(widthOf(await follower.next(2))).toBeCloseTo(600, -1.3);
  expect(calls).toEqual(['start 1', 'follow 2', 'start 2']);
  const later = new ThinFollower(eyes, picture, start);
  later.resume([{ index: 1, mask: paste(seen.mask, seen.view, picture, 270, 480), width: 270, confidence: 0.85 }], 0);
  expect(later.needs).toEqual([0, 1]);
  calls.length = 0;
  expect(widthOf(await later.next(2))).toBeCloseTo(600, -1.3);
  expect(calls).toEqual(['start 1', 'follow 2', 'start 2']);
});
