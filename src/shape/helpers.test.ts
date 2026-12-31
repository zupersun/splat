import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Piece } from './crew';
import { Helpers } from './helpers';
import { PATIENCE_MS } from './patience';

/** Answers with what it was asked. The first `silent` of them never do. */
let silent = 0;
let made: FakeWorker[] = [];
class FakeWorker {
  onmessage?: (event: { data: unknown }) => void;
  onerror?: () => void;
  heard: unknown[] = [];
  ended = false;
  private readonly dead = made.length < silent;
  constructor() { made.push(this); }
  postMessage(order: { kind: string }) {
    this.heard.push(order);
    if (order.kind !== 'sides' && order.kind !== 'long' && !this.dead) queueMicrotask(() => this.onmessage?.({ data: { outcome: order } }));
  }
  terminate() { this.ended = true; }
}

beforeEach(() => {
  [silent, made] = [0, []];
  vi.useFakeTimers();
  vi.stubGlobal('Worker', FakeWorker);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const pieces = ['a', 'b', 'c'].map((kind) => ({ kind }) as unknown as Piece);

it('gives the outcomes in order', async () => {
  expect(await new Helpers(2).all(pieces)).toEqual(pieces);
  expect(made).toHaveLength(2);
});

it('replaces a helper that stays silent, and tells the new one what the old one knew', async () => {
  silent = 1;
  const helpers = new Helpers(2);
  helpers.brief([]);
  const outcomes = helpers.all(pieces);
  await vi.advanceTimersByTimeAsync(PATIENCE_MS);
  expect(await outcomes).toEqual(pieces);
  expect(made.map(({ ended }) => ended)).toEqual([true, false, false]);
  expect(made[2].heard[0]).toEqual({ kind: 'sides', sides: [] });
  helpers.end();
  expect(made.every(({ ended }) => ended)).toBe(true);
});

it('goes on for as long as there is something to do', async () => {
  const left = [...pieces];
  const heard: unknown[] = [];
  await new Helpers(2).each(() => {
    const piece = left.shift();
    return piece && [piece, (outcome) => heard.push(outcome)];
  });
  expect(heard).toEqual(pieces);
});

it('does what is asked for meanwhile once a helper is done with the first', async () => {
  const helpers = new Helpers(1);
  const others = ['d', 'e'].map((kind) => ({ kind }) as unknown as Piece);
  expect(await Promise.all([helpers.all(pieces), helpers.all(others)])).toEqual([pieces, others]);
});

it('does not wait for a helper that is still busy with something else, once its own work is done', async () => {
  const helpers = new Helpers(2);
  let isDone = false;
  void helpers.all(['long', 'a'].map((kind) => ({ kind }) as unknown as Piece)).then(() => { isDone = true; });
  expect(await helpers.all(pieces)).toEqual(pieces);
  expect(isDone).toBe(false);
});
