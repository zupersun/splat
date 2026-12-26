import type { Made } from './usdz.worker';

export const USDZ = 'model/vnd.usdz+zip';
/** It takes a second or two. A worker that iOS has ended says nothing. */
const SILENCE_MS = 60_000;

/** The object as a file that opens with a tap on iPhones, iPads and Macs. Null when it was not scanned here: other splats have no surface. */
export function makeUsdz(splat: ArrayBuffer, signal: AbortSignal): Promise<File | null> {
  const worker = new Worker(new URL('./usdz.worker.ts', import.meta.url), { type: 'module' });
  let timer: ReturnType<typeof setTimeout>;
  return new Promise<File | null>((resolve, reject) => {
    timer = setTimeout(() => reject(new Error('the file took too long')), SILENCE_MS);
    signal.addEventListener('abort', () => reject(new Error('left')), { once: true });
    worker.onerror = (event) => reject(new Error(event.message || 'the file maker did not start'));
    worker.onmessage = ({ data }: MessageEvent<Made>) => {
      if ('problem' in data) reject(new Error(data.problem));
      else resolve('file' in data ? new File([data.file], 'object.usdz', { type: USDZ }) : null);
    };
    // A copy goes there: the page still shows the object.
    worker.postMessage(splat);
  }).finally(() => {
    clearTimeout(timer);
    worker.terminate();
  });
}
