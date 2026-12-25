// The page that check.mjs drives: runs the real module on a scan and compares
// its outlines with known ones.

import { cutOutObject, type CutOut, type Tap } from '../cutOutObject';
import { Outliner } from '../outliner';

export interface Comparison {
  picture: number;
  /** Shared part of the two outlines, over all of both. */
  overlap: number;
  /** Shares of the known outline. */
  missing: number;
  extra: number;
  confidence: number;
}

const fetchBlob = async (url: string) => (await fetch(url)).blob();

/** `openFor` keeps the model open for so many more milliseconds, as while filming. */
async function run(pictures: string[], tap: Tap, stopAfter?: number, openFor = 0) {
  const steps: Record<string, number> = {};
  const stop = new AbortController();
  const blobs = await Promise.all(pictures.map(fetchBlob));
  const from = performance.now();
  let outlines = 0;
  const outliner = new Outliner();
  const cut = await cutOutObject(outliner, blobs, tap, {
    signal: stop.signal,
    onProgress: (step) => { steps[step] = Math.round(performance.now() - from); },
    onOutline: () => { if (++outlines === stopAfter) stop.abort(new Error('Stopped by the check')); },
  }).catch((error) => {
    outliner.close();
    throw error;
  });
  const ms = Math.round(performance.now() - from);
  await new Promise((resolve) => setTimeout(resolve, openFor));
  // The library may only report when it is asked to do something.
  if (openFor) await outliner.next({ index: blobs.length, picture: blobs[0] });
  outliner.close();
  return { cut, steps, ms };
}

/** Compares with known outlines. Entries without one are skipped. */
async function compare(cut: CutOut, known: (string | null)[]): Promise<Comparison[]> {
  const results: Comparison[] = [];
  for (const [picture, url] of known.entries()) {
    if (!url) continue;
    const { mask, width, height, confidence } = cut.outlines[picture];
    const truth = await readMask(url, width, height);
    let [both, only, extra] = [0, 0, 0];
    truth.forEach((value, i) => {
      const inside = mask !== null && mask[i] > 127;
      if (value > 127) inside ? both++ : only++;
      else if (inside) extra++;
    });
    const size = both + only;
    results.push({ picture, overlap: size + extra ? both / (size + extra) : 1, missing: size ? only / size : 0, extra: extra / Math.max(1, size), confidence });
  }
  return results;
}

async function readMask(url: string, width: number, height: number): Promise<Uint8Array> {
  const bitmap = await createImageBitmap(await fetchBlob(url));
  const context = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!;
  context.imageSmoothingQuality = 'high';
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  return new Uint8Array(context.getImageData(0, 0, width, height).data.filter((_, i) => i % 4 === 0));
}

Object.assign(window, { run, compare, readMask });
