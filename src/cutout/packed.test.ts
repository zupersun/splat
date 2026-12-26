import { expect, it } from 'vitest';
import { DownloadProblem } from '../problems';
// @ts-expect-error It is plain JavaScript, for Node.
import { pack } from './browser/pack.mjs';
import { unpacked } from './packed';

const read = async (parts: Uint8Array[], bytes: number) => new Uint8Array(await new Response(unpacked(new Blob(parts as BlobPart[]).stream(), bytes)).arrayBuffer());

it.each([1, 1000, 2 ** 20, 2 ** 20 + 1, 2 ** 21 + 12_345])('gives back a file of %i bytes exactly', async (length) => {
  const file = Uint8Array.from({ length }, (_, i) => (i * i * 7 + (i >> 9)) % 253);
  const got = await read(pack(file, 2), length);
  expect(got.length).toBe(length);
  expect(got.every((v, i) => v === file[i])).toBe(true);
});

it('says that it did not arrive when something is missing or wrong', async () => {
  const file = Uint8Array.from({ length: 50_000 }, (_, i) => (i * i) % 251);
  const [first, second] = pack(file, 2) as Uint8Array[];
  await expect(read([first], file.length)).rejects.toBeInstanceOf(DownloadProblem);
  await expect(read([second, first], file.length)).rejects.toBeInstanceOf(DownloadProblem);
  await expect(read([first, second], file.length + 2)).rejects.toBeInstanceOf(DownloadProblem);
});
