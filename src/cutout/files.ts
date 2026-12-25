import { DownloadProblem } from '../problems';

/**
 * The folder on our own site that holds the outline models and the programs
 * that run them. They are not in git: where they will live is not decided.
 * Until then, `node src/cutout/browser/files.mjs <folder with the two models>`
 * puts them in `cutout-files/`, which git ignores.
 */
export const CUTOUT_FILES = '/cutout-files/';

/** What is fetched for each way of working. Nothing is fetched for a way that is not used. */
export const TRACKER_FILES = {
  loader: 'mask_tracker_wasm_module_internal.js',
  program: 'mask_tracker_wasm_module_internal.wasm',
  model: 'edgetam_S512_m2_fp16.task',
};
export const SEGMENTER_FILES = {
  loader: 'vision_wasm_module_internal.js',
  program: 'vision_wasm_module_internal.wasm',
  model: 'interactive_segmentation.task',
};
export type EngineFiles = typeof TRACKER_FILES;

/** The model stays on the phone under this name, so that the next scan need not fetch it. Browsers may not keep a file this large by themselves. */
const SHELF = 'cutout-files';

/** A connection that sends nothing for this long will not either. */
export const STALLED_MS = 30_000;

/**
 * Fetches everything one way of working needs, so that it is there by the time
 * the scan is finished. `onProgress` gets the share that has arrived, going by
 * the model, which is most of it. Fails with a DownloadProblem.
 */
export async function fetchAhead(folder: string, { loader, program, model }: EngineFiles, onProgress: (share: number) => void = () => {}): Promise<void> {
  // The browser keeps these two, because the library fetches them itself.
  const programs = [loader, program].map((name) => fetchWhole(folder + name));
  // Private browsing may refuse the shelf. Then the model is fetched when it is opened.
  const shelf = await globalThis.caches?.open(SHELF).catch(() => undefined);
  const wait = [...programs];
  if (shelf && !(await shelf.match(folder + model))) {
    wait.push(fetchFile(folder + model, onProgress).then((response) => shelf.put(folder + model, response)).catch((error) => {
      if (error instanceof DownloadProblem) throw error;
      console.warn('The model could not be kept', error);
    }));
  }
  await Promise.all(wait);
  onProgress(1);
}

/** Fetches a file that the browser then keeps. Fails with a DownloadProblem. */
export async function fetchWhole(url: string): Promise<void> {
  await (await fetchFile(url, () => {})).arrayBuffer();
}

async function fetchFile(url: string, onProgress: (share: number) => void): Promise<Response> {
  const stop = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const alive = () => {
    clearTimeout(timer);
    timer = setTimeout(() => stop.abort(), STALLED_MS);
  };
  /** Settles like `work`, or fails when the connection has gone quiet. */
  const orStalled = async <T>(work: Promise<T>): Promise<T> => {
    alive();
    const quiet = new Promise<never>((_, reject) => stop.signal.addEventListener('abort', () => reject(new Error('it stopped arriving')), { once: true }));
    try {
      return await Promise.race([work, quiet]);
    } catch (error) {
      throw new DownloadProblem(`Could not load ${url}: ${error instanceof Error ? error.message : error}`);
    } finally {
      clearTimeout(timer);
    }
  };
  const response = await orStalled(fetch(url, { signal: stop.signal }));
  if (!response.ok || !response.body) throw new DownloadProblem(`Could not load ${url} (${response.status})`);
  // Vite and many hosts answer a missing file with the start page.
  if (response.headers.get('content-type')?.includes('text/html')) throw new DownloadProblem(`${url} is not on this server`);
  const total = Number(response.headers.get('content-length'));
  const reader = response.body.getReader();
  let received = 0;
  const watched = new ReadableStream<Uint8Array>({
    async pull(to) {
      const { done, value } = await orStalled(reader.read());
      if (done) return to.close();
      received += value.length;
      if (total) onProgress(Math.min(1, received / total));
      to.enqueue(value);
    },
    cancel: (reason) => reader.cancel(reason),
  });
  return new Response(watched, { headers: response.headers });
}

/** Opens a model, telling how much of it has been read. */
export async function openModel(url: string, onProgress: (share: number) => void): Promise<ReadableStreamDefaultReader<Uint8Array>> {
  const kept = await globalThis.caches?.open(SHELF).then((shelf) => shelf.match(url)).catch(() => undefined);
  if (!kept) return (await fetchFile(url, onProgress)).body!.getReader();
  const total = Number(kept.headers.get('content-length'));
  let received = 0;
  const reader = kept.body!.getReader();
  return {
    read: async () => {
      const part = await reader.read();
      received += part.value?.length ?? 0;
      if (total) onProgress(Math.min(1, received / total));
      return part;
    },
  } as ReadableStreamDefaultReader<Uint8Array>;
}
