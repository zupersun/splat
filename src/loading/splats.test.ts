import { describe, expect, it } from 'vitest';
import { cube } from './objects/testing';
import { construction, FIELDS, LEADS, Sorter, TURN, type Vector } from './splats';

const object = cube;
const data = construction(object);
const rows = Array.from({ length: data.length / FIELDS }, (_, i) => Array.from(data.subarray(i * FIELDS, (i + 1) * FIELDS)));
const parts = rows.slice(0, object.length);

describe('construction', () => {
  it('has a cloud of points that is much smaller than the object, and near its splats', () => {
    const leaders = parts.filter((row) => row[19] === LEADS);
    expect(leaders.length).toBeGreaterThan(800);
    expect(leaders.length).toBeLessThan(object.length / 2);
    for (const row of parts) expect(Math.hypot(row[0]! - row[16]!, row[1]! - row[17]!, row[2]! - row[18]!)).toBeLessThan(0.2);
  });

  it('every point has exactly one splat that starts as it', () => {
    const point = (row: number[]) => row.slice(16, 19).join();
    const leaders = parts.filter((row) => row[19] === LEADS).map(point);
    expect(new Set(leaders).size).toBe(leaders.length);
    expect(new Set(parts.map(point)).size).toBe(leaders.length);
  });

  const leaders = parts.filter((row) => row[19] === LEADS);

  it('finds points bit by bit, on every side at once', () => {
    for (let axis = 0; axis < 3; axis++) for (const side of [-1, 1]) {
      const times = leaders.filter((row) => row[axis]! * side > 0.98).map((row) => row[23]!);
      const early = times.filter((time) => time < 0.5).length / times.length;
      expect(early).toBeGreaterThan(0.3);
      expect(early).toBeLessThan(0.7);
    }
  });

  it('forms the surface in a few chunks, which begin at different times', () => {
    const turns = leaders.map((row) => row[TURN]!);
    expect(Math.min(...turns)).toBe(0);
    expect(Math.max(...turns)).toBe(1);
    // A chunk begins where a point comes before everything around it.
    const begins = leaders
      .filter((row) => leaders.every((other) => other === row || Math.hypot(...[16, 17, 18].map((i) => row[i]! - other[i]!)) > 0.4 || other[TURN]! > row[TURN]!))
      .map((row) => row[TURN]!)
      .sort((a, b) => a - b);
    expect(begins.length).toBeGreaterThan(7);
    expect(begins.length).toBeLessThan(20);
    expect(begins.at(-1)! - begins[0]!).toBeGreaterThan(0.4);
  });

  it('holds only usable numbers, few enough for any phone', () => {
    expect(data.every(Number.isFinite)).toBe(true);
    expect(rows.length).toBeLessThan(26_000);
  });
});

it('draws the farthest first, from wherever it is seen', () => {
  const sorter = new Sorter(data);
  for (const towards of [[0, 0, 1], [0.6, 0, -0.8], [-0.48, 0.6, 0.64]] as Vector[]) {
    const order = Array.from(sorter.sort(towards));
    expect(new Set(order).size).toBe(rows.length);
    const depths = order.map((i) => towards.reduce((sum, value, axis) => sum + value * rows[i]![axis]!, 0));
    for (let i = 1; i < depths.length; i++) expect(depths[i]!).toBeGreaterThan(depths[i - 1]! - 0.003);
  }
});
