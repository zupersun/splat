import { unzipSync } from 'fflate';
import { expect, it } from 'vitest';
import { framesToZip } from './exportFrames';

it('packs frames so that sorting by file name keeps capture order', async () => {
  const frames = Array.from({ length: 11 }, (_, i) => ({
    image: new Blob([new Uint8Array([i])], { type: 'image/jpeg' }),
    time: i,
    focus: 1,
  }));
  const files = unzipSync(new Uint8Array(await (await framesToZip(frames)).arrayBuffer()));
  const inNameOrder = Object.keys(files).filter((name) => name.endsWith('.jpg')).sort().map((name) => files[name][0]);
  expect(inNameOrder).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
});

it('includes what was found out about the scan', async () => {
  const found = { tap: { picture: 0, x: 0.5, y: 0.4 } };
  const files = unzipSync(new Uint8Array(await (await framesToZip([], found)).arrayBuffer()));
  expect(JSON.parse(new TextDecoder().decode(files['found.json']))).toEqual(found);
});
