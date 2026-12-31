import { DownloadProblem } from '../problems';
import { unpacked } from './packed';

/**
 * The folder on our own site that holds the outline models and the programs
 * that run them. They are not in git: where they will live is not decided.
 * Until then, `node src/cutout/browser/files.mjs <folder with the two models>`
 * puts them in `cutout-files/`, which git ignores.
 */
export const CUTOUT_FILES = '/cutout-files/';

/**
 * What is fetched for each way of working. Nothing is fetched for a way that is
 * not used. The model comes packed (browser/pack.mjs) and in `parts`, named
 * after it: free hosting takes no file over 25 MiB. `bytes` is its own length.
 */
export const TRACKER_FILES = {
  loader: 'mask_tracker_wasm_module_internal.js',
  program: 'mask_tracker_wasm_module_internal.wasm',
  model: 'edgetam_S512_m2_fp16.task',
  bytes: 36_718_439,
  parts: 2,
};
export const SEGMENTER_FILES = {
  loader: 'vision_wasm_module_internal.js',
  program: 'vision_wasm_module_internal.wasm',
  model: 'interactive_segmentation.task',
  bytes: 30_525_312,
  parts: 2,
};
export type EngineFiles = typeof TRACKER_FILES;
export type ModelFile = Pick<EngineFiles, 'model' | 'bytes' | 'parts'>;
export const partOf = (model: string, part: number) => `${model}.packed${part + 1}`;

/** The model stays on the phone under this name, so that the next scan need not fetch it. Browsers may not keep a file this large by themselves. */
const SHELF = 'cutout-files';

/** A connection that sends nothing for this long gets a new try. On a weak signal a stuck connection often stays stuck, and a new one works. */
export const QUIET_MS = 8_000;
/** With nothing at all arriving for this long, there is no connection. It was 30 seconds and one try, and a phone on a weak signal gave up at once. */
export const PATIENCE_MS = 180_000;
/** Waits between tries, in milliseconds. The last goes on. */
const WAITS = [500, 1000, 2000, 4000];

/**
 * Fetches everything one way of working needs, so that it is there by the time
 * the scan is finished. `onProgress` gets the share that has arrived, going by
 * the model, which is most of it. Fails with a DownloadProblem.
 */
export async function fetchAhead(folder: string, files: EngineFiles, onProgress: (share: number) => void = () => {}): Promise<void> {
  // The browser keeps these two, because the library fetches them itself.
  const programs = [files.loader, files.program].map((name) => fetchWhole(folder + name));
  await Promise.all([...programs, shelve(folder, files, onProgress)]);
  onProgress(1);
}

/** Fetches a model that the phone does not have yet. Private browsing may refuse the shelf. Then it is fetched when it is opened. */
export async function shelve(folder: string, files: ModelFile, onProgress: (share: number) => void = () => {}): Promise<void> {
  const shelf = await globalThis.caches?.open(SHELF).catch(() => undefined);
  if (!shelf || (await shelf.match(folder + files.model))) return;
  try {
    await shelf.put(folder + files.model, new Response(await fetchModel(folder, files, onProgress)));
  } catch (error) {
    if (error instanceof DownloadProblem) throw error;
    console.warn('The model could not be kept', error);
  }
}

async function fetchModel(folder: string, { model, bytes, parts }: ModelFile, onProgress: (share: number) => void): Promise<ReadableStream<Uint8Array<ArrayBuffer>>> {
  const packed: Blob[] = [];
  for (let part = 0; part < parts; part++) packed.push(await (await fetchPatiently(folder + partOf(model, part), (share) => onProgress((part + share) / parts), true)).blob());
  return unpacked(new Blob(packed).stream() as ReadableStream<Uint8Array<ArrayBuffer>>, bytes);
}

/** Fetches a file that the browser then keeps. Fails with a DownloadProblem. */
export async function fetchWhole(url: string): Promise<void> {
  await fetchPatiently(url, () => {}, false);
}

/**
 * Tries until the whole file is here. With `goOn`, a new try asks only for what
 * is missing. That is for files that we keep ourselves: a browser does not keep
 * what came in pieces.
 */
async function fetchPatiently(url: string, onProgress: (share: number) => void, goOn: boolean): Promise<Response> {
  let parts: Uint8Array<ArrayBuffer>[] = [];
  let received = 0;
  let total = 0;
  let type = '';
  let heard = Date.now();
  for (let tries = 0; ; tries++) {
    try {
      const response = await fetchFile(url, QUIET_MS, { headers: received ? { range: `bytes=${received}-` } : {}, ...(goOn && { cache: 'no-store' }) });
      if (response.status !== 206) {
        [parts, received] = [[], 0];
        total = Number(response.headers.get('content-length'));
        type = response.headers.get('content-type') ?? '';
      }
      const reader = response.body!.getReader();
      for (let part = await reader.read(); !part.done; part = await reader.read()) {
        parts.push(part.value as Uint8Array<ArrayBuffer>);
        received += part.value.length;
        heard = Date.now();
        tries = 0;
        // Not every server says how long a file is. That it is on its way counts too.
        onProgress(total ? Math.min(1, received / total) : 0);
      }
      return new Response(new Blob(parts), { headers: { 'content-type': type, 'content-length': String(received) } });
    } catch (error) {
      if (!(error instanceof DownloadProblem) || error.lasting || Date.now() - heard > PATIENCE_MS) throw error;
      if (!goOn) [parts, received] = [[], 0];
      await pause(WAITS[Math.min(tries, WAITS.length - 1)]);
    }
  }
}

/** Shorter when the phone says that it has a connection again. */
const pause = (ms: number) => new Promise<void>((resolve) => {
  const done = () => {
    clearTimeout(timer);
    globalThis.removeEventListener?.('online', done);
    resolve();
  };
  const timer = setTimeout(done, ms);
  globalThis.addEventListener?.('online', done);
});

async function fetchFile(url: string, quietFor: number, how: RequestInit): Promise<Response> {
  const stop = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const alive = () => {
    clearTimeout(timer);
    timer = setTimeout(() => stop.abort(), quietFor);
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
  const response = await orStalled(fetch(url, { ...how, signal: stop.signal }));
  if (!response.ok || !response.body) throw new DownloadProblem(`Could not load ${url} (${response.status})`, response.status < 500);
  // Vite and many hosts answer a missing file with the start page.
  if (response.headers.get('content-type')?.includes('text/html')) throw new DownloadProblem(`${url} is not on this server`, true);
  const reader = response.body.getReader();
  const watched = new ReadableStream<Uint8Array>({
    async pull(to) {
      const { done, value } = await orStalled(reader.read());
      if (done) return to.close();
      to.enqueue(value);
    },
    cancel: (reason) => reader.cancel(reason),
  });
  return new Response(watched, { status: response.status, headers: response.headers });
}

/** Opens a model, telling how much of it has been read. */
export async function openModel(folder: string, files: ModelFile, onProgress: (share: number) => void): Promise<ReadableStreamDefaultReader<Uint8Array>> {
  const shelf = await globalThis.caches?.open(SHELF).catch(() => undefined);
  const kept = await shelf?.match(folder + files.model).catch(() => undefined);
  if (!kept) return (await fetchModel(folder, files, onProgress)).getReader();
  let received = 0;
  const reader = kept.body!.getReader();
  return {
    read: async () => {
      const part = await reader.read();
      received += part.value?.length ?? 0;
      // A damaged model, or the one of an older version of the page. The next try fetches it again.
      if (part.done ? received !== files.bytes : received > files.bytes) {
        await shelf!.delete(folder + files.model).catch(() => {});
        throw new DownloadProblem(`The kept ${files.model} has ${received} bytes instead of ${files.bytes}`);
      }
      onProgress(Math.min(1, received / files.bytes));
      return part;
    },
  } as ReadableStreamDefaultReader<Uint8Array>;
}
