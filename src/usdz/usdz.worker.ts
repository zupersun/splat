// Turns a finished object into a file for Apple devices, away from the page so
// that it keeps answering. One file, then the page ends this worker.

import { bake } from './bake';
import { meshOf } from './mesh';
import { readSkin } from './readTiles';
import { unfold } from './unfold';
import { usdzOf } from './usdz';

/** Pixels a side. */
const PICTURE = 2048;
const QUALITY = 0.9;

export type Made = { file: Uint8Array<ArrayBuffer> } | { problem: string } | { notOurs: true };

const worker = self as unknown as { onmessage: (event: MessageEvent<ArrayBuffer>) => void; postMessage(made: Made, move?: Transferable[]): void };

worker.onmessage = async ({ data }) => {
  try {
    const skin = await readSkin(data);
    if (!skin) return worker.postMessage({ notOurs: true });
    const flat = unfold(meshOf(skin), PICTURE);
    const canvas = new OffscreenCanvas(PICTURE, PICTURE);
    canvas.getContext('2d')!.putImageData(new ImageData(bake(skin, flat), PICTURE, PICTURE), 0, 0);
    const jpeg = await (await canvas.convertToBlob({ type: 'image/jpeg', quality: QUALITY })).arrayBuffer();
    const file = usdzOf(flat, new Uint8Array(jpeg));
    worker.postMessage({ file }, [file.buffer]);
  } catch (error) {
    worker.postMessage({ problem: String(error) });
  }
};
