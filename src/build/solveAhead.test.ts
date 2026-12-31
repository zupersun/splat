import { expect, it } from 'vitest';
import type { Outline } from '../cutout/outliner';
import type { GuessOrder } from '../depth/guess.worker';
import { GuessAhead } from '../depth/guessAhead';
import { SolveAhead } from './solveAhead';

const nothing = { mask: null, width: 4, height: 4, around: null } as unknown as Outline;

function begin() {
  const told: GuessOrder[] = [];
  const worker = { postMessage: (order: GuessOrder) => told.push(order), terminate() {}, onmessage: null };
  const ahead = new SolveAhead(1, new GuessAhead(() => {}, () => worker as unknown as Worker));
  return { ahead, asked: () => told.map((order) => (order.kind === 'picture' ? order.index : order.kind)) };
}

it('lets depths be guessed only while the outlines keep up', () => {
  const { ahead, asked } = begin();
  ahead.outline(0, new Blob(), nothing, 0);
  ahead.outline(1, new Blob(), nothing, 5);
  ahead.outline(2, new Blob(), nothing, 4);
  expect(asked()).toEqual([0]);
  ahead.outline(3, new Blob(), nothing, 1);
  expect(asked()).toEqual([0, 1, 2, 3]);
});

it('has them wait after filming, until all outlines are there', () => {
  const { ahead, asked } = begin();
  ahead.over();
  ahead.outline(0, new Blob(), nothing, 0);
  expect(asked()).toEqual([]);
  ahead.guessing!.noMore();
  expect(asked()).toEqual([0, 'finish']);
});
