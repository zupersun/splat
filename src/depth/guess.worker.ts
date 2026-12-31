// Guesses depths away from the page. Ending this worker gives back all of its memory.

import type { WindowGuess } from '../shape/surface/guessed';
import { openDepthModel } from './files';
import { Groups, guessTogether, type Pictured } from './guesses';
import { DepthNet } from './net';

export type GuessOrder = ({ kind: 'picture'; index: number } & Pictured) | { kind: 'finish' };
export type GuessAnswer = { type: 'guesses'; guesses: { index: number; guess: WindowGuess | null }[] } | { type: 'open' } | { type: 'log'; line: string } | { type: 'done' } | { type: 'failed'; message: string };

const scope = self as unknown as { onmessage: ((event: MessageEvent<GuessOrder>) => void) | null; postMessage(message: GuessAnswer, transfer?: Transferable[]): void };

let net: Promise<DepthNet> | undefined;
/** One group after the other. */
let work = Promise.resolve();
const fail = (error: unknown) => scope.postMessage({ type: 'failed', message: String(error) });

const groups = new Groups<Pictured>((group) => {
  work = work.then(async () => {
    const model = await (net ??= open());
    const started = performance.now();
    const guesses = await guessTogether(model, group.map(({ one }) => one));
    scope.postMessage({ type: 'log', line: `guessed depths of pictures ${group[0].index}-${group.at(-1)!.index} in ${((performance.now() - started) / 1000).toFixed(2)} s, ${Math.round(model.most / 1e6)} MB` });
    scope.postMessage({ type: 'guesses', guesses: group.map(({ index }, i) => ({ index, guess: guesses[i] })) }, guesses.flatMap((guess) => (guess ? [guess.depth.buffer as ArrayBuffer] : [])));
  });
  work.catch(fail);
});

scope.onmessage = ({ data }) => {
  if (data.kind === 'picture') return groups.add(data.index, data);
  groups.finish();
  void work.then(() => scope.postMessage({ type: 'done' }), () => {});
};

async function open(): Promise<DepthNet> {
  const started = performance.now();
  const adapter = await navigator.gpu?.requestAdapter();
  if (!adapter) throw new Error('No graphics chip available');
  const [device, { index, data }] = await Promise.all([adapter.requestDevice(), openDepthModel()]);
  void device.lost.then(({ reason, message }) => fail(`The graphics chip stopped: ${reason} ${message}`));
  device.addEventListener('uncapturederror', ({ error }) => fail(error.message));
  scope.postMessage({ type: 'open' });
  scope.postMessage({ type: 'log', line: `depth model open after ${((performance.now() - started) / 1000).toFixed(1)} s` });
  return new DepthNet(device, index, data);
}
