// Workers on a phone can stop answering without any error, for example when
// the phone took back their memory. Waiting for one forever, or until the whole
// build is given up, costs the person their time and a good part of the object.

/** Longer than any answer should take, even on a slow phone. */
export const PATIENCE_MS = 20_000;

export class Silent extends Error {}

/** The same answer, or a Silent error when it takes too long. */
export function within<T>(answer: Promise<T>, ms = PATIENCE_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const silent = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Silent(`no answer in ${ms / 1000} s`)), ms); });
  return Promise.race([answer, silent]).finally(() => clearTimeout(timer));
}

/** Asks `worker`, and if it stays silent a new one, which gets all the time it needs. Gives the worker that answered. */
export async function askOrReplace<T>(worker: Worker, renew: () => Worker, ask: (worker: Worker) => Promise<T>): Promise<{ answer: T; worker: Worker }> {
  try {
    return { answer: await within(ask(worker)), worker };
  } catch (error) {
    if (!(error instanceof Silent)) throw error;
    worker.terminate();
    const another = renew();
    return { answer: await ask(another), worker: another };
  }
}
