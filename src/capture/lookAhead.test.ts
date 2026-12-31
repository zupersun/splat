import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LookAhead, type GuideSoFar } from './lookAhead';
import { orientationToQuaternion } from './motion';
import type { Sightings } from '../shape/cameras/features';
import type { Look } from './sides';

class FakeWorker {
  static last: FakeWorker;
  onmessage?: (event: { data: unknown }) => void;
  onerror?: () => void;
  asked: { picture: Blob }[] = [];
  terminate = vi.fn();
  constructor() { FakeWorker.last = this; }
  postMessage(job: { picture: Blob }) { this.asked.push(job); }
  answer(data: unknown) { this.onmessage!({ data }); }
}
const picture = (name: string) => new Blob([name]);

let page: { hidden: boolean };
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('Worker', FakeWorker);
  vi.stubGlobal('document', (page = { hidden: false }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const facing = (degrees: number) => orientationToQuaternion(degrees, 70, 0);
const at = (side: number, more: Partial<Look> = {}): Look => ({
  side, heading: side, zero: 0, stayed: true, down: 20, stand: 0, unsure: false, round: false, known: false, guessed: false, flat: false, place: { x: 0.5, y: 0.5 }, ...more,
});

it('looks at one picture at a time and keeps what it found under the right number', async () => {
  const saveSightings = vi.fn(async () => {});
  const ahead = new LookAhead({ saveSightings });
  const { last: worker } = FakeWorker;
  ahead.add(1, 0, picture('a'));
  ahead.add(1, 1, picture('b'));
  ahead.add(1, 2, picture('c'));
  expect(worker.asked).toHaveLength(1);
  worker.answer({ sightings: 'of a' });
  expect(worker.asked).toHaveLength(2);
  worker.answer({ problem: 'unreadable' });
  worker.answer({ sightings: 'of c' });
  expect(saveSightings.mock.calls).toEqual([[1, 0, 'of a'], [1, 2, 'of c']]);
});

it('goes on by the direction of the phone when the worker breaks, and loses no picture', () => {
  const looks: Look[] = [];
  const ahead = new LookAhead({ saveSightings: async () => {} }, (look) => looks.push(look));
  const { last: worker } = FakeWorker;
  ahead.add(1, 0, picture('a'), { tap: { x: 0.5, y: 0.5 } }, facing(0));
  ahead.add(1, 1, picture('b'), {}, facing(20));
  worker.onerror!();
  ahead.add(1, 2, picture('c'), {}, facing(40));
  expect(looks).toHaveLength(3);
  expect(Math.abs(looks[2].side - looks[0].side)).toBeCloseTo(40, 0);
  expect(looks.some((look) => look.unsure)).toBe(false);
  expect(ahead.behind).toBe(0);
});

it('leaves what it worked out, with the picture it was busy with, and goes on from there', () => {
  const first = new LookAhead({ saveSightings: async () => {} });
  const { last: worker } = FakeWorker;
  first.add(1, 0, picture('a'), {}, facing(0));
  first.add(1, 1, picture('b'), {}, facing(20));
  worker.answer({ sightings: 'of a', look: at(0) });
  let soFar: GuideSoFar | undefined;
  first.stop((found) => (soFar = found));
  expect(worker.asked.at(-1)).toEqual({ kind: 'leave' });
  worker.answer({ sightings: 'of b', look: at(20) });
  expect(worker.terminate).not.toHaveBeenCalled();
  worker.answer({ findings: 'all of it' });
  expect(worker.terminate).toHaveBeenCalled();
  expect(soFar).toEqual({ looks: [{ look: at(0), picture: 0 }, { look: at(20), picture: 1 }], held: facing(20), findings: 'all of it' });

  const looks: number[] = [];
  const next = new LookAhead({ saveSightings: async () => {} }, (_, index) => looks.push(index));
  next.takeUp(soFar!);
  expect(FakeWorker.last.asked).toEqual([{ kind: 'take up', findings: 'all of it' }]);
  next.add(1, 2, picture('c'), {}, facing(40));
  FakeWorker.last.answer({ sightings: 'of c', look: at(40) });
  expect(looks).toEqual([2]);
  next.stop((found) => (soFar = found));
  FakeWorker.last.answer({ findings: 'more' });
  expect(soFar!.looks.map((one) => one.picture)).toEqual([0, 1, 2]);
});

it('does not wait for a worker that no longer answers when it stops', () => {
  const ahead = new LookAhead({ saveSightings: async () => {} });
  ahead.add(1, 0, picture('a'));
  FakeWorker.last.answer({ sightings: 'of a', look: at(0) });
  ahead.stop(() => {});
  vi.advanceTimersByTime(6000);
  expect(FakeWorker.last.terminate).toHaveBeenCalled();
});

it('does not guess at sides without a worker and without a direction', () => {
  const looks: Look[] = [];
  const ahead = new LookAhead({ saveSightings: async () => {} }, (look) => looks.push(look));
  FakeWorker.last.onerror!();
  ahead.add(1, 0, picture('a'));
  expect(looks[0].unsure).toBe(true);
});

it('goes on looking when landmarks cannot be saved, because the guide needs to know the sides', async () => {
  const looks: unknown[] = [];
  const ahead = new LookAhead({ saveSightings: () => Promise.reject(new Error('full')) }, (look) => looks.push(look));
  const { last: worker } = FakeWorker;
  ahead.add(1, 0, picture('a'));
  worker.answer({ sightings: 'of a', look: 'at a' });
  await Promise.resolve();
  ahead.add(1, 1, picture('b'));
  worker.answer({ sightings: 'of b', look: 'at b' });
  expect(looks).toEqual(['at a', 'at b']);
});

it('leaves out pictures on a slow phone, so that the guide shows what is filmed now', () => {
  const saved: number[] = [];
  const ahead = new LookAhead({ saveSightings: async (_, index) => void saved.push(index) });
  const { last: worker } = FakeWorker;
  // Five pictures come in for every two that are looked at.
  for (let index = 0; index < 50; index++) {
    ahead.add(1, index, picture(String(index)));
    if (index % 5 === 4 || index % 5 === 2) worker.answer({ sightings: 'x' });
    expect(ahead.behind).toBeLessThanOrEqual(4);
  }
  expect(saved[0]).toBe(0);
  expect(saved.at(-1)).toBeGreaterThan(45);
});

it('leaves out every second picture first, because the build may do without those', () => {
  const saved: number[] = [];
  const ahead = new LookAhead({ saveSightings: async (_, index) => void saved.push(index) });
  const { last: worker } = FakeWorker;
  for (let index = 0; index < 40; index++) {
    ahead.add(1, index, picture(String(index)));
    if (index % 5 !== 0 && index % 5 !== 2) worker.answer({ sightings: 'x' });
  }
  const [half, others] = [0, 1].map((rest) => saved.filter((index) => index % 2 === rest).length);
  expect(half).toBeGreaterThan(others * 3);
});

it('never leaves out the first picture after a pause, or the guide would not know that there was one', () => {
  const saved: number[] = [];
  const ahead = new LookAhead({ saveSightings: async (_, index) => void saved.push(index) });
  const { last: worker } = FakeWorker;
  for (let index = 0; index < 12; index++) ahead.add(1, index, picture(String(index)), { afterPause: index === 4 });
  while (ahead.behind) worker.answer({ sightings: 'x' });
  expect(saved).toEqual([0, 4, 10, 11]);
});

it('goes on by the direction of the phone when the worker falls silent, but not because the page was hidden', () => {
  const looks: Look[] = [];
  const ahead = new LookAhead({ saveSightings: async () => {} }, (look) => looks.push(look));
  const { last: worker } = FakeWorker;
  ahead.add(1, 0, picture('a'), {}, facing(0));
  page.hidden = true;
  vi.advanceTimersByTime(600_000);
  page.hidden = false;
  vi.advanceTimersByTime(5000);
  expect(worker.terminate).not.toHaveBeenCalled();
  worker.answer({ sightings: 'of a', look: at(0) });
  vi.advanceTimersByTime(60_000); // Nothing was asked.
  ahead.add(1, 1, picture('b'), {}, facing(-20));
  ahead.add(1, 2, picture('c'), {}, facing(-40));
  vi.advanceTimersByTime(20_000);
  expect(worker.terminate).toHaveBeenCalled();
  expect(looks).toHaveLength(3);
  expect(looks[2]).toMatchObject({ unsure: false, blind: true });
  ahead.stop();
});

it('counts the sides of pictures that it left out, by the direction of the phone, unless the object was turned meanwhile', () => {
  const film = (stand: number) => {
    const looks: Look[] = [];
    const ahead = new LookAhead({ saveSightings: async () => {} }, (look) => looks.push(look));
    for (let index = 0; index < 8; index++) ahead.add(1, index, picture(String(index)), {}, facing(-10 * index));
    FakeWorker.last.answer({ sightings: 'x', look: at(0) });
    FakeWorker.last.answer({ sightings: 'x', look: at(60, { stand }) });
    ahead.stop();
    return looks.map(({ side }) => Math.round(side));
  };
  expect(film(0)).toEqual([0, 10, 20, 30, 40, 50, 60]);
  expect(film(1)).toEqual([0, 60]);
});

it('tells about pictures in order, also when new ones are left out while it still goes through the earlier ones', () => {
  const told: number[] = [];
  const ahead = new LookAhead({ saveSightings: async () => {} }, (_, number) => told.push(number));
  const { last: worker } = FakeWorker;
  for (let i = 0; i < 4; i++) ahead.add(1, i, picture('earlier'), {}, facing(i * 10), {});
  ahead.add(1, 4, picture('first new one'), { afterPause: true }, facing(0));
  for (let i = 5; i < 11; i++) ahead.add(1, i, picture('new'), {}, facing(i));
  for (let n = 0; n < worker.asked.length; n++) worker.answer({ sightings: '', look: at(n) });
  expect(told).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
});

it('tells the worker where outlines found the object, each once, and not before it has seen that picture', () => {
  const ahead = new LookAhead({ saveSightings: async () => {} });
  const { last: worker } = FakeWorker;
  const aims = () => worker.asked.map((job) => (job as unknown as { aim: { outlined: { picture: number }[] } }).aim.outlined.map((p) => p.picture));
  ahead.add(1, 0, picture('a'));
  ahead.outlined({ picture: 0, x: 0.4, y: 0.5 });
  ahead.outlined({ picture: 2, x: 0.4, y: 0.5 });
  ahead.add(1, 1, picture('b'));
  worker.answer({ sightings: 'x', look: at(0) });
  ahead.add(1, 2, picture('c'));
  worker.answer({ sightings: 'x', look: at(0) });
  expect(aims()).toEqual([[], [0], [2]]);
  ahead.stop();
});

it('does not look for landmarks again that were found before, and leaves out none of the pictures from storage', () => {
  const saved: number[] = [];
  const ahead = new LookAhead({ saveSightings: async (_, index) => void saved.push(index) });
  const { last: worker } = FakeWorker;
  const known = { n: 1 } as Sightings;
  for (let index = 0; index < 6; index++) ahead.add(1, index, picture(String(index)), {}, facing(0), { sightings: index === 3 ? undefined : known });
  while (ahead.behind) worker.answer({ sightings: 'x', look: at(0) });
  expect(worker.asked.map((job) => (job as { ahead?: Sightings }).ahead)).toEqual([known, known, known, undefined, known, known]);
  expect(saved).toEqual([3]);
});
