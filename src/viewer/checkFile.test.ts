import { gzipSync } from 'fflate';
import { expect, it, vi } from 'vitest';
import { spzBytes, writeSpz } from '../shape/spz';
import { openFile } from './checkFile';

const n = 1000;
const splats = { count: n, centre: new Float32Array(n * 3), size: new Float32Array(n * 3).fill(0.01), turn: new Float32Array(n * 4), colour: new Float32Array(n * 3), opacity: new Float32Array(n) };
const file = (content: BlobPart, name = 'thing.spz') => new File([content], name);

it('lets a scan through', async () => {
  const packed = await writeSpz(splats);
  expect(await openFile(file(packed))).toEqual({ bytes: packed });
});

it('stops a small file that unpacks to something enormous', async () => {
  const inside = new Uint8Array(200_000_000);
  inside.set(spzBytes(splats));
  const bomb = gzipSync(inside).slice();
  expect(bomb.length).toBeLessThan(1_000_000);
  expect(await openFile(file(bomb))).toEqual({ problem: expect.stringMatching(/too large/) });
}, 30_000); // Packing it takes seconds on a busy computer.

it('stops a file that says it has more splats than a phone can draw', async () => {
  const many = spzBytes(splats);
  new DataView(many.buffer).setUint32(8, 20_000_000, true);
  expect(await openFile(file(gzipSync(many).slice()))).toEqual({ problem: expect.stringMatching(/too large/) });
});

it('does not even read a file that is far too large', async () => {
  const video = file('x', 'holiday.mov');
  Object.defineProperty(video, 'size', { value: 4e9 });
  const read = vi.spyOn(video, 'arrayBuffer');
  expect(await openFile(video)).toEqual({ problem: expect.stringMatching(/too large/) });
  expect(read).not.toHaveBeenCalled();
});

it('says so when a file is damaged or something else', async () => {
  expect(await openFile(file(Uint8Array.of(0x1f, 0x8b, 1, 2, 3)))).toEqual({ problem: expect.stringMatching(/damaged/) });
  expect(await openFile(file('NGSP and then version 4'))).toEqual({ problem: expect.stringMatching(/cannot open/) });
  expect(await openFile(file(gzipSync(new Uint8Array(50)).slice()))).toEqual({ problem: expect.stringMatching(/cannot open/) });
  expect(await openFile(file(''))).toEqual({ problem: expect.stringMatching(/cannot open/) });
});

it('opens the unpacked kinds', async () => {
  expect(await openFile(file('ply\n', 'thing.ply'))).toHaveProperty('bytes');
  expect(await openFile(file(new Uint8Array(64), 'thing.splat'))).toHaveProperty('bytes');
});
