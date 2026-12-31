import { CUTOUT_FILES, openModel, shelve } from '../cutout/files';
import type { Index } from './net';

/** Made by browser/pack.mjs. `bytes` is how long the file is once it is unpacked. */
const MODEL = { model: 'depth_anything_3_small_m8.bin', bytes: 28222603, parts: 2 };

/** So that it is there when it is needed. */
export const fetchDepthModel = () => shelve(CUTOUT_FILES, MODEL);

/** The model's tables. The file begins with how long the list of them is, and the list. */
export async function openDepthModel(): Promise<{ index: Index; data: ArrayBuffer }> {
  await fetchDepthModel();
  const reader = await openModel(CUTOUT_FILES, MODEL, () => {});
  const file = new Uint8Array(MODEL.bytes);
  let at = 0;
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    file.set(part.value, at);
    at += part.value.length;
  }
  const long = new DataView(file.buffer).getUint32(0, true);
  return { index: JSON.parse(new TextDecoder().decode(file.subarray(4, 4 + long))), data: file.buffer.slice(4 + long) };
}
