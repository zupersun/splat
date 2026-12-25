import { expect, it } from 'vitest';
import type { Prompt } from './findObject';
import { Follower, REMEMBERS, type Eyes, type Seen, type Start } from './followObject';
import { boxAround, GRID } from './masks';
import { boxIn, paste, regionOf, type PictureSize, type Region, type View } from './views';

const picture = { width: 1080, height: 1920 };
const prompt: Prompt = { points: [{ x: 0.5, y: 0.5 }], box: { left: 0.3, top: 0.3, right: 0.7, bottom: 0.7 } };
const at = (x: number, y: number, size = 300): Region => ({ left: x - size / 2, top: y - size / 2, right: x + size / 2, bottom: y + size / 2 });

/** Follows it through a whole scan, the way cutOutObject.ts does: to the end first, then back from the tapped picture. */
async function followObject(eyes: Eyes, count: number, size: PictureSize, from: Start, onSeen: (index: number, seen: Seen | null) => void): Promise<void> {
  for (const step of [1, -1]) {
    if (step < 0 && from.picture === 0) return;
    const follower = new Follower(eyes, size, from);
    const first = await follower.begin();
    if (step > 0) onSeen(from.picture, first);
    for (let i = from.picture + step; i >= 0 && i < count; i += step) onSeen(i, await follower.next(i));
  }
}

/** An object that is where `places` says, or nowhere. It is outlined as far as the view reaches. */
function world(places: (Region | null)[], options: { forgets?: number[] } = {}) {
  const calls: string[] = [];
  let lostTrack = false;
  const look = (index: number, view: View): Seen => {
    const place = places[index];
    const mask = new Uint8Array(GRID * GRID);
    const box = place && boxIn(place, view);
    if (!box || box.right <= box.left || box.bottom <= box.top || lostTrack) return { mask, view, confidence: 0, visible: false };
    for (let y = Math.floor(box.top * GRID); y < box.bottom * GRID; y++) mask.fill(255, y * GRID + Math.floor(box.left * GRID), y * GRID + Math.ceil(box.right * GRID));
    return { mask, view, confidence: 0.98, visible: true };
  };
  const eyes: Eyes = {
    async start(index, view) {
      calls.push(`start ${index}`);
      lostTrack = false;
      return look(index, view);
    },
    async follow(index, view) {
      calls.push(`follow ${index}`);
      if (options.forgets?.includes(index)) {
        options.forgets = options.forgets.filter((i) => i !== index);
        lostTrack = true;
      }
      return look(index, view);
    },
  };
  return { eyes, calls };
}
const start = { picture: 2, view: { x: 200, y: 700, size: 600 }, prompt };
async function run(places: (Region | null)[], options = {}) {
  const { eyes, calls } = world(places, options);
  const seen: (Seen | null)[] = places.map(() => null);
  await followObject(eyes, places.length, picture, start, (index, result) => { seen[index] = result; });
  return { seen, calls };
}
/** Pixels of the object that the outline holds, as a share of all of them. */
const share = (seen: Seen | null, size = 300) => (seen ? (seen.mask.filter((v) => v > 127).length * (seen.view.size / GRID) ** 2) / size ** 2 : 0);

it('goes to the end first, then from the tapped picture back to the beginning', async () => {
  const { calls, seen } = await run(Array.from({ length: 5 }, () => at(500, 1000)));
  expect(calls).toEqual(['start 2', 'follow 3', 'follow 4', 'start 2', 'follow 1', 'follow 0']);
  for (const result of seen) expect(share(result)).toBeCloseTo(1, 1);
});

it('looks again with a wider view when the object jumped to the edge', async () => {
  const { seen } = await run([at(500, 1000), at(500, 1000), at(500, 1000), at(830, 1000), at(840, 1000)]);
  expect(share(seen[3])).toBeCloseTo(1, 1);
  expect(share(seen[4])).toBeCloseTo(1, 1);
});

it('moves the view when the object jumped so far that every view cuts it', async () => {
  const { seen } = await run([at(500, 1000), at(500, 1000), at(500, 1000), at(500, 1560), at(500, 1560)]);
  expect(share(seen[3])).toBeCloseTo(1, 1);
});

it('does not take an object for an arm because it came closer and jumped at once', async () => {
  const { seen } = await run([at(500, 1000), at(500, 1000), at(500, 1000), at(450, 1560, 460)]);
  expect(share(seen[3], 460)).toBeCloseTo(1, 1);
});

it('believes that the object is suddenly much closer when the model says so twice', async () => {
  const places = [at(500, 1000), at(500, 1000), at(500, 1000), at(500, 1300, 500), at(500, 1300, 500)];
  const { seen, calls } = await run(places);
  expect(share(seen[3], 500)).toBeCloseTo(1, 1);
  expect(calls.slice(calls.indexOf('follow 3'), calls.indexOf('follow 4'))).toContain('start 2');
});

it('finds the object again after it left the picture', async () => {
  const { seen } = await run([at(500, 1000), at(500, 1000), at(500, 1000), null, null, at(300, 1500)]);
  expect(seen.map((s) => s !== null)).toEqual([true, true, true, false, false, true]);
});

it('starts afresh from the last good picture when the model loses track', async () => {
  const { seen, calls } = await run(Array.from({ length: 6 }, () => at(500, 1000)), { forgets: [4] });
  expect(seen.every((s) => s !== null)).toBe(true);
  expect(calls).toContain('start 3');
});

it('does not start from a picture where the outline was doubtful', async () => {
  const { eyes, calls } = world(Array.from({ length: 6 }, () => at(500, 1000)), { forgets: [5] });
  const doubtful: Eyes = { start: eyes.start, follow: async (index, view) => ({ ...(await eyes.follow(index, view)), ...(index === 4 && { confidence: 0.7 }) }) };
  await followObject(doubtful, 6, picture, start, () => {});
  expect(calls).toContain('start 3');
  expect(calls).not.toContain('start 4');
});

it('outlines the tapped picture even when it is the only one, and always first', async () => {
  const { eyes } = world([at(500, 1000)]);
  const order: number[] = [];
  await followObject(eyes, 1, picture, { ...start, picture: 0 }, (index) => { order.push(index); });
  expect(order).toEqual([0]);
  const { eyes: more } = world([at(500, 1000), at(500, 1000), at(500, 1000)]);
  await followObject(more, 3, picture, start, (index) => { order.push(index); });
  expect(order).toEqual([0, 2, 1, 0]);
});

/** Outlines a hand as well in picture 4, unless it was shown a good picture right before. */
function grabbed(second: 'sees the object' | 'agrees', count = 6) {
  const { eyes, calls } = world(Array.from({ length: count }, (_, i) => at(500, 1000, i === 4 ? 450 : 300)));
  const { eyes: without } = world(Array.from({ length: count }, () => at(500, 1000)));
  let fresh = false;
  const wrapped: Eyes = {
    start: (...args) => { fresh = true; return eyes.start(...args); },
    follow: (index, view) => {
      const better = fresh && second === 'sees the object';
      fresh = false;
      return (better ? without : eyes).follow(index, view);
    },
  };
  return { eyes: wrapped, calls };
}

it('asks again when the outline suddenly grows, and leaves out what only one answer has', async () => {
  const seen: (Seen | null)[] = [];
  await followObject(grabbed('sees the object').eyes, 6, picture, start, (index, result) => { seen[index] = result; });
  expect(share(seen[4])).toBeCloseTo(1, 1);
  expect(share(seen[5])).toBeCloseTo(1, 1);
});

it('keeps a larger outline when both answers have it', async () => {
  const seen: (Seen | null)[] = [];
  await followObject(grabbed('agrees').eyes, 6, picture, start, (index, result) => { seen[index] = result; });
  expect(share(seen[4])).toBeCloseTo(2.25, 1);
});

it('gives no outline when an arm came along, and goes on from the last good picture', async () => {
  const arm: Region = { left: 350, top: -2000, right: 650, bottom: 1150 };
  const { eyes, calls } = world([at(500, 1000), at(500, 1000), at(500, 1000), at(500, 1000), arm, at(500, 1000)]);
  const seen: (Seen | null)[] = [];
  await followObject(eyes, 6, { width: 1080, height: 6000 }, start, (index, result) => { seen[index] = result; });
  expect(seen[4]).toBeNull();
  expect(share(seen[5])).toBeCloseTo(1, 1);
  expect(calls).toContain('start 3');
});

it('takes an arm for an arm when it reaches in from the edge of the picture', async () => {
  const arm: Region = { left: 0, top: 850, right: 700, bottom: 1150 };
  const { seen } = await run([at(700, 1000), at(700, 1000), at(700, 1000), { ...arm, left: 0, right: 850 }, at(700, 1000)]);
  expect(seen[3]).toBeNull();
  expect(share(seen[4])).toBeCloseTo(1, 1);
});

it('knows an object that slid out of one side and comes back in at another', async () => {
  const places = [at(500, 1000), at(500, 1000), at(500, 1000), { left: 0, top: 900, right: 200, bottom: 1200 }, { left: 690, top: 1250, right: 1080, bottom: 1550 }];
  const { seen } = await run(places);
  expect(seen[4]).not.toBeNull();
});

it('does not switch to some small thing while the object is out of the picture', async () => {
  const thing = at(420, 1100, 60);
  const { seen } = await run([at(500, 1000), at(500, 1000), at(500, 1000), thing, thing, at(560, 1050)]);
  expect(seen[3]).toBeNull();
  expect(seen[4]).toBeNull();
  expect(share(seen[5])).toBeCloseTo(1, 1);
});

it('accepts an object that comes closer bit by bit', async () => {
  const sizes = [300, 300, 300, 380, 480, 600];
  const { seen } = await run(sizes.map((size) => at(500, 1000, size)));
  sizes.forEach((size, i) => expect(share(seen[i], size)).toBeCloseTo(1, 1));
});

it('wants to be surer when the object comes back than while it stays in sight', async () => {
  const { eyes } = world(Array.from({ length: 7 }, () => at(500, 1000)));
  const unsure: Eyes = {
    start: eyes.start,
    follow: async (index, view) => {
      const seen = await eyes.follow(index, view);
      if (index === 3) return { ...seen, confidence: 0.2 };
      return index === 4 ? { ...seen, confidence: 0.92 } : seen;
    },
  };
  const seen: (Seen | null)[] = [];
  await followObject(unsure, 7, picture, start, (index, result) => { seen[index] = result; });
  expect(seen.map((s) => s !== null)).toEqual([true, true, true, false, false, true, true]);
});

it('goes back to the tapped picture when the last good one does not help', async () => {
  const { calls } = await run([at(500, 1000), at(500, 1000), at(500, 1000), at(500, 1000), null, at(500, 1000)]);
  expect(calls.slice(calls.indexOf('follow 4'), calls.indexOf('follow 5'))).toEqual(['follow 4', 'follow 4', 'start 3', 'follow 4', 'start 2', 'follow 4']);
});

it('knows the object again when it comes back a good deal larger', async () => {
  const { seen } = await run([at(500, 1000), at(500, 1000), at(500, 1000), null, null, ...Array.from({ length: 4 }, () => at(500, 1000, 520))]);
  expect(seen.slice(5).every((s) => s !== null)).toBe(true);
});

it('shows the model again what it had in mind after it was asked about something else', async () => {
  const { eyes, calls } = world(Array.from({ length: 5 }, () => at(500, 1000)));
  const follower = new Follower(eyes, picture, { ...start, picture: 0 });
  await follower.begin();
  await follower.next(1);
  await follower.next(2);
  follower.interrupt();
  expect(share(await follower.next(3))).toBeCloseTo(1, 1);
  await follower.next(4);
  expect(calls).toEqual(['start 0', 'follow 1', 'follow 2', 'start 0', 'follow 1', 'follow 2', 'follow 3', 'follow 4']);
  expect(new Set(follower.needs)).toEqual(new Set([0, 1, 2, 3, 4]));
});

it('goes on from an outline that an earlier page made, even when the object was out of sight since', async () => {
  const places = [at(200, 400), at(700, 1500), null, at(720, 1500)];
  const { eyes, calls } = world(places);
  const view = { x: 0, y: 700, size: 1080 };
  const seen = (await eyes.start(1, view, prompt)).mask;
  calls.length = 0;
  const follower = new Follower(eyes, picture, { ...start, picture: 0 });
  follower.resume([{ index: 1, mask: paste(seen, view, picture, 270, 480), width: 270, confidence: 0.98 }], 1);
  expect(share(await follower.next(3))).toBeCloseTo(1, 1);
  expect(calls).toEqual(['start 0', 'follow 1', 'follow 3']);
});

/** A box with a stick on it. When following, that is only there in views up to `finest` wide. */
function withStick(finest: number) {
  const { eyes, calls } = world(Array.from({ length: 5 }, () => at(500, 1000)));
  const { eyes: stick } = world(Array.from({ length: 5 }, () => ({ left: 490, top: 700, right: 510, bottom: 850 })));
  const add = (one: Seen, two: Seen): Seen => ({ ...one, mask: one.mask.map((v, i) => Math.max(v, two.mask[i])) });
  const both: Eyes = {
    start: async (index, view, p) => add(await eyes.start(index, view, p), await stick.start(index, view, p)),
    follow: async (index, view) => (view.size > finest ? eyes.follow(index, view) : add(await eyes.follow(index, view), await stick.follow(index, view))),
  };
  return { eyes: both, calls };
}
const fine = { ...start, picture: 0, view: { x: 0, y: 500, size: 1080 }, thin: 'parts' as const };

it('looks twice at an object with thin parts, the second time closer', async () => {
  const { eyes, calls } = withStick(700);
  const follower = new Follower(eyes, picture, fine);
  await follower.begin();
  for (const index of [1, 2]) {
    const { mask, view } = (await follower.next(index))!;
    expect(regionOf(boxAround(mask)!, view).top).toBeCloseTo(700, -1);
  }
  expect(calls).toEqual(['start 0', 'follow 1', 'follow 1', 'follow 2', 'follow 2']);
});

it('keeps the first look when the closer one shows less', async () => {
  const { eyes } = world([at(500, 1000), at(500, 1000)]);
  const { eyes: less } = world([at(500, 1000), at(500, 1000, 270)]);
  const follower = new Follower({ start: eyes.start, follow: (index, view) => (view.size > 600 ? eyes : less).follow(index, view) }, picture, fine);
  await follower.begin();
  expect(share(await follower.next(1))).toBeCloseTo(1, 1);
});

const [stick, handle] = [
  { left: 490, top: 700, right: 510, bottom: 860 },
  { left: 640, top: 960, right: 700, bottom: 980 },
];
/** A box of which the first look also shows `far`, and the closer one also `near`. */
function twoLooks(far: Region[], near: Region[]) {
  const all = (parts: Region[]) => [at(500, 1000), ...parts].map((part) => world([part, part]).eyes);
  const see = async (eyes: Eyes[], index: number, view: View): Promise<Seen> => {
    const seen = await Promise.all(eyes.map((one) => one.follow(index, view)));
    return { ...seen[0], mask: seen[0].mask.map((_, i) => Math.max(...seen.map(({ mask }) => mask[i]))) };
  };
  return { start: (index: number, view: View) => see(all(far), index, view), follow: (index: number, view: View) => see(all(view.size > 700 ? far : near), index, view) };
}
const shows = ({ mask, view }: Seen, x: number, y: number) => mask[Math.floor(((y - view.y) / view.size) * GRID) * GRID + Math.floor(((x - view.x) / view.size) * GRID)] > 127;

it('keeps a thin part that the closer look missed', async () => {
  const follower = new Follower(twoLooks([stick], []), picture, fine);
  await follower.begin();
  const seen = (await follower.next(1))!;
  expect(seen.view.size).toBeLessThan(700);
  expect(shows(seen, 500, 720)).toBe(true);
});

it('leaves the opening of a handle open that only the closer look shows', async () => {
  const [top, side, web] = [handle, { ...handle, left: 690, bottom: 1080 }, { ...handle, bottom: 1080 }];
  const bottom = { ...handle, top: 1060, bottom: 1080 };
  const follower = new Follower(twoLooks([web], [top, side, bottom]), picture, fine);
  await follower.begin();
  const seen = (await follower.next(1))!;
  expect(shows(seen, 695, 1020)).toBe(true);
  expect(shows(seen, 670, 1020)).toBe(false);
});

it('looks closer from the picture on that first shows a thin part, also after an earlier page', async () => {
  const places = Array.from({ length: 5 }, () => at(500, 1000));
  const { eyes, calls } = world(places);
  const { eyes: straw } = world(places.map((_, i) => (i === 2 ? stick : null)));
  const both: Eyes = { start: eyes.start, follow: async (index, view) => {
    const [one, two] = [await eyes.follow(index, view), await straw.follow(index, view)];
    return { ...one, mask: one.mask.map((v, i) => Math.max(v, two.mask[i])) };
  } };
  const plain = { ...fine, thin: undefined };
  const follower = new Follower(both, picture, plain);
  await follower.begin();
  expect(follower.thin).toBe(false);
  let seen: Seen | null = null;
  for (const index of [1, 2, 3]) seen = await follower.next(index);
  expect(calls).toEqual(['start 0', 'follow 1', 'follow 2', 'follow 2', 'follow 3', 'follow 3']);
  expect(follower.thin).toBe(true);
  calls.length = 0;
  const later = new Follower(both, picture, plain);
  later.resume([{ index: 3, mask: paste(seen!.mask, seen!.view, picture, 270, 480), width: 270, confidence: 0.98, thin: true }], 0);
  await later.next(4);
  expect(calls).toEqual(['start 0', 'follow 3', 'follow 3', 'follow 4', 'follow 4']);
});

it('remembers both looks when it goes on after a question or an earlier page', async () => {
  const { eyes, calls } = withStick(700);
  const follower = new Follower(eyes, picture, fine);
  await follower.begin();
  const seen = (await follower.next(1))!;
  follower.interrupt();
  calls.length = 0;
  await follower.next(2);
  expect(calls).toEqual(['start 0', 'follow 1', 'follow 1', 'follow 2', 'follow 2']);
  calls.length = 0;
  const later = new Follower(eyes, picture, fine);
  later.resume([{ index: 1, mask: paste(seen.mask, seen.view, picture, 270, 480), width: 270, confidence: 0.98 }], 0);
  await later.next(2);
  expect(calls).toEqual(['start 0', 'follow 1', 'follow 1', 'follow 2', 'follow 2']);
});

it('remembers as many pictures of an object with thin parts, although it looks twice at each', async () => {
  const places = Array.from({ length: 22 }, () => at(500, 1000));
  const { eyes } = world(places);
  const follower = new Follower(eyes, picture, fine);
  await follower.begin();
  for (let i = 1; i < 22; i++) await follower.next(i);
  expect(new Set(follower.needs).size).toBeGreaterThanOrEqual(17);
});

it('goes back to the tapped picture after it had to show the model another one', async () => {
  // The handle of a mug is behind it in picture 3, and a hand in picture 4 makes the model start again from there.
  const { eyes, calls } = grabbed('sees the object', 7);
  const { eyes: grip } = world(Array.from({ length: 7 }, () => ({ left: 640, top: 950, right: 700, bottom: 1080 })));
  let knows = true;
  const add = async (seen: Promise<Seen>, index: number, view: View): Promise<Seen> => {
    const [one, two] = [await seen, await grip.follow(index, view)];
    return knows && index !== 3 ? { ...one, mask: one.mask.map((v, i) => Math.max(v, two.mask[i])) } : one;
  };
  const mug: Eyes = {
    start: (index, view, asked) => { knows = index !== 3; return add(eyes.start(index, view, asked), index, view); },
    follow: (index, view) => add(eyes.follow(index, view), index, view),
  };
  const seen: (Seen | null)[] = [];
  await followObject(mug, 7, picture, start, (index, result) => { seen[index] = result; });
  expect(shows(seen[6]!, 680, 1000)).toBe(true);
  // Picture 5 needs no help, so the hand is gone. `grabbed` does not write down the look right after a start.
  expect(calls.slice(calls.lastIndexOf('start 3') + 1, calls.indexOf('follow 6') + 1).slice(-5)).toEqual(['follow 5', 'start 2', 'follow 4', 'follow 5', 'follow 6']);
});

/** A model that knows the object only from views within 60 degrees of one that it was shown or remembers. Pictures are 8 degrees apart, and in those with a hand it needs help. */
function turning(count: number, hands: number[]) {
  const { eyes } = world(Array.from({ length: count }, () => at(500, 1000)));
  const looks = Array.from({ length: count }, () => 0);
  let [memory, helped, now] = [[] as number[], false, 0];
  const nothing = (view: View): Seen => ({ mask: new Uint8Array(GRID * GRID), view, confidence: 0.1, visible: false });
  const model: Eyes = {
    start: (index, view, asked) => { looks[now]++; [memory, helped] = [[index], true]; return eyes.start(index, view, asked); },
    follow: async (index, view) => {
      looks[now]++;
      const known = memory.some((other) => Math.abs(other - index) * 8 <= 60) && (!hands.includes(index) || helped || index < now);
      helped = false;
      if (!known) return nothing(view);
      memory = [memory[0], ...[...memory.slice(1), index].slice(-REMEMBERS)];
      return eyes.follow(index, view);
    },
  };
  return { model, looks, at: (index: number) => { now = index; } };
}

it('needs no more help after a hand, although the object shows another side than in the tapped picture', async () => {
  const { model, looks, at: picked } = turning(40, [12, 13, 14]);
  const follower = new Follower(model, picture, { ...start, picture: 0 });
  await follower.begin();
  for (let i = 1; i < 40; i++) {
    picked(i);
    expect(await follower.next(i)).not.toBeNull();
  }
  // Once for all three pictures with the hand it is reminded, when the first one without is done.
  expect(looks.slice(15, 18)).toEqual([1, 17, 1]);
  expect(looks.slice(17)).toEqual(looks.slice(17).map(() => 1));
});
