import { expect, it } from 'vitest';

const files = import.meta.glob<string>('./{shape,cutout,depth,usdz}/**/*.ts', { query: '?raw', import: 'default', eager: true });

// Safari looks such a constant up each time, and the bundler does not put its number in its place. One loop took 280 ms instead of 20.
it('gives every number of its own a line of its own, not a list', () => {
  const lists = Object.entries(files).filter(([name]) => !name.includes('.test.')).flatMap(([name, code]) => (code.match(/^(export )?const \[[^\]]*\] = \[[^[\]{]*\];/gm) ?? []).filter((line) => !line.includes('new ')).map((line) => `${name}: ${line}`));
  expect(Object.keys(files).length).toBeGreaterThan(100);
  expect(lists).toEqual([]);
});
