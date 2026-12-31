import { describe, expect, it } from 'vitest';
import { broadly, type Average } from './bands';
import type { Points } from '../surface/surface';

const STEP = 0.01;
const SIDE = 120;
const DARK = 0.03;

/** A sheet of points, folded by 90 degrees in the middle when `fold` says so. */
function sheet(fold = false): Points {
  const at: number[] = [];
  const facing: number[] = [];
  for (let v = 0; v < SIDE; v++) {
    for (let u = 0; u < SIDE; u++) {
      const x = (u - SIDE / 2 + 0.5) * STEP;
      if (fold && x > 0) at.push(0, v * STEP, -x), facing.push(1, 0, 0);
      else at.push(x, v * STEP, 0), facing.push(0, 0, 1);
    }
  }
  return { count: SIDE * SIDE, at: Float32Array.from(at), facing: Float32Array.from(facing) };
}

/** What pictures show that see this colour in every column, the same in red, green and blue, or nothing there. */
const showing = (colour: (u: number) => number | null): Average => {
  const columns = Array.from({ length: SIDE * SIDE }, (_, i) => colour(i % SIDE));
  return { log: Float32Array.from(columns.flatMap((c) => Array(3).fill(Math.log((c ?? 0) + DARK)))), weight: Float32Array.from(columns, (c) => (c === null ? 0 : 1)) };
};
/** What is added in the middle row. */
const changeOf = (points: Points, some: Average, all: Average) => {
  const change = broadly(points, some, all, STEP)(points);
  return (u: number) => change[(60 * SIDE + u) * 3];
};

describe('the broad colours of a round', () => {
  it('are brought to those of all, by the same for print and what is around it', () => {
    const print = (u: number) => (u % 6 < 3 ? 1 : 0.1);
    const change = changeOf(sheet(), showing((u) => 0.35 * print(u) - DARK), showing((u) => 0.5 * print(u) - DARK));
    for (const u of [3, 30, 60, 61, 62, 63, 64, 65, 110]) expect(change(u)).toBeCloseTo(Math.log(0.5 / 0.35), 3);
  });

  it('change little by little where another round begins to show the same', () => {
    const change = changeOf(sheet(), showing(() => 0.35), showing((u) => (u < 60 ? 0.35 : 0.5)));
    expect(change(20)).toBeCloseTo(0, 3);
    expect(change(100)).toBeGreaterThan(0.3);
    for (let u = 0; u + 1 < SIDE; u++) expect(Math.abs(change(u + 1) - change(u))).toBeLessThan(0.05);
  });

  it('do not take print for light where a round lies a little beside the others', () => {
    const gap = (from: number) => (u: number) => (u >= from && u < from + 6 ? 0.02 : 0.6);
    const change = changeOf(sheet(), showing((u) => gap(57)(u) * 0.8), showing(gap(60)));
    const light = Math.log(0.63 / 0.51);
    for (const u of [20, 50, 54, 66, 70, 100]) expect(Math.abs(change(u) - light)).toBeLessThan(0.05);
  });

  it('do not run over an edge from one side to the next', () => {
    const change = changeOf(sheet(true), showing(() => 0.4), showing((u) => (u < 60 ? 0.6 : 0.3)));
    expect(change(58)).toBeCloseTo(Math.log(0.63 / 0.43), 2);
    expect(change(61)).toBeCloseTo(Math.log(0.33 / 0.43), 2);
  });

  it('say nothing of places that it does not show, and never change much', () => {
    const points = sheet();
    expect(changeOf(points, showing((u) => (u < 60 ? 0.4 : null)), showing(() => 0.6))(110)).toBe(0);
    expect(changeOf(points, showing(() => 0.02), showing(() => 1))(60)).toBeLessThan(0.71);
  });
});
