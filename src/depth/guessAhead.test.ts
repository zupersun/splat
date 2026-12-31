import { afterEach, expect, it, vi } from 'vitest';
import type { GuessAnswer, GuessOrder } from './guess.worker';
import { GuessAhead } from './guessAhead';

const guess = { depth: new Float32Array(4), lens: 1, size: 2, window: { x: 0, y: 0, size: 1 } };

afterEach(() => vi.useRealTimers());

function begin() {
  const told: GuessOrder[] = [];
  const lines: string[] = [];
  const worker = { postMessage: (order: GuessOrder) => told.push(order), terminate: () => { worker.isOver = true; }, isOver: false, onmessage: null as ((event: { data: GuessAnswer }) => void) | null };
  const ahead = new GuessAhead((line) => lines.push(line), () => worker as unknown as Worker);
  return { ahead, told, lines, worker, answer: (data: GuessAnswer) => worker.onmessage!({ data }) };
}

it('asks once for each picture and gives what came back', async () => {
  const { ahead, told, worker, answer } = begin();
  ahead.add(0, new Blob(), null);
  ahead.add(0, new Blob(), null);
  ahead.add(1, new Blob(), null);
  const all = ahead.finish();
  expect(told.map((order) => order.kind)).toEqual(['picture', 'picture', 'finish']);
  answer({ type: 'guesses', guesses: [{ index: 1, guess }] });
  answer({ type: 'done' });
  expect(await all).toEqual([undefined, guess]);
  expect(worker.isOver).toBe(true);
});

it('gives what it has when something goes wrong', async () => {
  const { ahead, lines, worker, answer } = begin();
  answer({ type: 'guesses', guesses: [{ index: 0, guess }] });
  answer({ type: 'failed', message: 'no graphics' });
  expect(await ahead.finish()).toEqual([guess]);
  expect(worker.isOver).toBe(true);
  expect(lines.join()).toContain('no graphics');
});

it('does without where there are no workers', async () => {
  const ahead = new GuessAhead(() => {}, () => { throw new Error('none'); });
  ahead.add(0, new Blob(), null);
  expect(await ahead.finish()).toEqual([]);
});

it('does not wait long for a model that is still on its way', async () => {
  vi.useFakeTimers();
  const { ahead, lines, worker } = begin();
  ahead.add(0, new Blob(), null);
  const all = ahead.finish();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(await all).toEqual([]);
  expect(worker.isOver).toBe(true);
  expect(lines.join()).toContain('not here');
});

it('lets a model that is here finish', async () => {
  vi.useFakeTimers();
  const { ahead, worker, answer } = begin();
  ahead.add(0, new Blob(), null);
  answer({ type: 'open' });
  const all = ahead.finish();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(worker.isOver).toBe(false);
  answer({ type: 'guesses', guesses: [{ index: 0, guess }] });
  answer({ type: 'done' });
  expect(await all).toEqual([guess]);
});

it('goes on in the background after the last picture for as long as nobody waits', async () => {
  vi.useFakeTimers();
  const { ahead, told, worker, answer } = begin();
  ahead.add(0, new Blob(), null);
  ahead.noMore();
  expect(told.at(-1)).toEqual({ kind: 'finish' });
  await vi.advanceTimersByTimeAsync(60_000);
  expect(worker.isOver).toBe(false);
  answer({ type: 'open' });
  answer({ type: 'guesses', guesses: [{ index: 0, guess }] });
  answer({ type: 'done' });
  expect(await ahead.finish()).toEqual([guess]);
});

it('leaves the graphics chip to the outlines after filming, until the last of them is there', async () => {
  const { ahead, told } = begin();
  ahead.add(0, new Blob(), null);
  ahead.wait();
  ahead.add(1, new Blob(), null);
  ahead.add(2, new Blob(), null);
  expect(told.length).toBe(1);
  ahead.noMore();
  expect(told.map((order) => (order.kind === 'picture' ? order.index : order.kind))).toEqual([0, 1, 2, 'finish']);
});
