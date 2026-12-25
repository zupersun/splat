import { expect, it } from 'vitest';
import type { Eyes, Seen, Start } from './followObject';
import { ThinFollower } from './followThin';
import { areaOf, boxAround, GRID } from './masks';
import { boxIn, paste, regionOf, type Region, type View } from './views';

const picture = { width: 1080, height: 1920 };
const BAR = 24;

/** Glasses, more or less: a rectangle of thin bars, 600 by 300, with one bar in the middle. */
const at = (left: number, top: number, wide = 600): Region => ({ left, top, right: left + wide, bottom: top + 300 });
const start: Start = { picture: 0, view: { x: 0, y: 500, size: 1080 }, prompt: { points: [], box: boxIn(at(200, 900), { x: 0, y: 500, size: 1080 }) }, thin: 'all' };

interface Quirks {
  /** From this picture on half of it is all that the model sees. */
  half?: number;
  /** In this picture it takes everything inside the frame, and is less sure. */
  fills?: number;
  /** In this one too, whatever it was shown. */
  blurred?: number;
  /** In this one half of it is all there is to see, whatever it was shown. */
  covered?: number;
}
/** Outlines the frame. The quirks are for a model that was not shown a picture with a prompt right before. */
function world(places: (Region | null)[], { half = 99, fills, blurred, covered }: Quirks = {}) {
  const calls: string[] = [];
  let looks = 0;
  const draw = (index: number, view: View): Seen => {
    const place = places[index];
    const mask = new Uint8Array(GRID * GRID);
    if (!place) return { mask, view, confidence: 0, visible: false };
    const middle = (place.left + place.right) / 2;
    const [lost, full] = [index === covered || (looks > 2 && index >= half), index === blurred || (looks > 2 && index === fills)];
    for (let i = 0; i < mask.length; i++) {
      const x = view.x + ((i % GRID) + 0.5) * (view.size / GRID);
      const y = view.y + (Math.floor(i / GRID) + 0.5) * (view.size / GRID);
      if (x < place.left || x > (lost ? middle : place.right) || y < place.top || y > place.bottom) continue;
      const bar = Math.min(x - place.left, place.right - x, y - place.top, place.bottom - y, Math.abs(x - middle)) < BAR;
      if (full || bar) mask[i] = 255;
    }
    return { mask, view, confidence: full ? 0.65 : 0.9, visible: true };
  };
  const eyes: Eyes = {
    async start(index, view) {
      calls.push(`start ${index}`);
      looks = 0;
      return draw(index, view);
    },
    async follow(index, view) {
      calls.push(`follow ${index}`);
      looks++;
      return draw(index, view);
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

const still = (count: number) => Array.from({ length: count }, () => at(200, 900));
const twice = (index: number) => [`follow ${index}`, `follow ${index}`];

it('looks twice at every picture, the second time close up', async () => {
  const { seen, calls } = await follow([at(200, 900), at(230, 920), at(260, 900)]);
  for (const one of seen) expect(widthOf(one)).toBeCloseTo(600, -1.3);
  expect(calls).toEqual(['start 0', ...twice(1), ...twice(2)]);
});

it('finds a part again that was lost, by looking at the tapped picture', async () => {
  const { seen, calls } = await follow(still(5), { half: 2 });
  for (const one of seen) expect(widthOf(one)).toBeCloseTo(600, -1.3);
  expect(calls).toContain('start 0');
  expect(calls.lastIndexOf('start 0')).toBeGreaterThan(0);
});

it('does not keep the table that came along when the tapped picture tells better', async () => {
  const { seen } = await follow(still(4), { fills: 2 });
  const { seen: right } = await follow(still(4));
  const areas = (all: (Seen | null)[]) => all.map((one) => areaOf(one!.mask) * one!.view.size ** 2);
  areas(seen).forEach((area, i) => expect(area / areas(right)[i]).toBeCloseTo(1, 1));
});

it('goes on from the last picture that it was sure of', async () => {
  const { seen, calls, follower } = await follow(still(5), { blurred: 3 });
  expect(seen[2]).toBeNull();
  expect(widthOf(seen[3])).toBeCloseTo(600, -1.3);
  expect(calls.slice(calls.lastIndexOf('start 2'))).toEqual(['start 2', ...twice(4)]);
  expect(follower.needs).not.toContain(3);
});

it('does not go on from a picture that showed only a part', async () => {
  const { seen, follower } = await follow(still(5), { covered: 3 });
  expect(widthOf(seen[2])).toBeLessThan(400);
  expect(widthOf(seen[3])).toBeCloseTo(600, -1.3);
  expect(follower.needs).not.toContain(3);
});

it('looks further around when it jumped', async () => {
  const { seen } = await follow([at(200, 900), at(200, 900), at(200, 1500)]);
  expect(widthOf(seen[1])).toBeCloseTo(600, -1.3);
});

it('looks everywhere once it was lost', async () => {
  const { seen } = await follow([at(200, 100, 240), at(200, 100, 240), null, at(260, 1550, 240)]);
  expect(widthOf(seen[2])).toBeCloseTo(240, -1.3);
});

it('finds it again after it was out of the picture', async () => {
  const { seen } = await follow([at(200, 900), at(200, 900), null, null, at(260, 1000)]);
  expect(seen.map((one) => one !== null)).toEqual([true, false, false, true]);
});

it('has the same in mind after a question as without one', async () => {
  const { eyes, calls } = world(still(4));
  const follower = new ThinFollower(eyes, picture, start);
  await follower.begin();
  await follower.next(1);
  await follower.next(2);
  follower.interrupt();
  calls.length = 0;
  await follower.next(3);
  expect(calls).toEqual(['start 0', ...twice(1), ...twice(2), ...twice(3)]);
});

it('starts again from a good picture now and then, so that this never takes long', async () => {
  const { calls, follower } = await follow(still(14));
  expect(follower.needs.length).toBeLessThan(10);
  expect(calls.filter((call) => call.startsWith('start')).length).toBeGreaterThan(1);
});

it('goes on after an outline that an earlier page made', async () => {
  const { eyes, calls } = world([at(200, 900), at(230, 920), at(260, 900)]);
  const seen = await eyes.start(1, { x: 0, y: 500, size: 1080 }, start.prompt);
  const earlier = { index: 1, mask: paste(seen.mask, seen.view, picture, 270, 480), width: 270 };
  const later = new ThinFollower(eyes, picture, start);
  later.resume([{ ...earlier, confidence: 0.9 }], 0);
  expect(later.needs).toEqual([0, 1]);
  calls.length = 0;
  expect(widthOf(await later.next(2))).toBeCloseTo(600, -1.3);
  expect(calls).toEqual(['start 1', ...twice(2)]);
  const doubtful = new ThinFollower(eyes, picture, start);
  doubtful.resume([{ ...earlier, confidence: 0.65 }], 0);
  expect(doubtful.needs).toEqual([0]);
});
