// Everything a scan needs is fetched as soon as the page is open, and nobody can
// start before it is here. Otherwise somebody whose connection is gone would film
// something that cannot be built, and the page would only find out afterwards.

import { phoneLog } from './phoneLog';

export type Arrival = 'arriving' | 'here' | 'missing';

interface Fetches {
  /** The other parts of the page. */
  parts(onArriving: (share: number) => void): Promise<unknown>;
  /** The outline model. It is large, so filming may start once it is on its way. `onArriving` gets the share that has arrived. */
  model(onArriving: (share: number) => void): Promise<unknown>;
}

export class Tools {
  private state: Arrival = 'arriving';
  private started = false;
  /** How much of the parts has arrived, 0 to 1. */
  private share = 0;
  private readonly watchers = new Set<(state: Arrival, share: number) => void>();

  constructor(private readonly fetches: Fetches) {}

  get isMissing(): boolean {
    return this.state === 'missing';
  }

  /** `see` is told now, and at every change until the returned function is called. */
  watch(see: (state: Arrival, share: number) => void): () => void {
    this.watchers.add(see);
    see(this.state, this.share);
    return () => void this.watchers.delete(see);
  }

  /** Once everything is here, or will not come. */
  settled(): Promise<Arrival> {
    return new Promise((resolve) => {
      const stop = this.watch((state) => {
        if (state === 'arriving') return;
        resolve(state);
        queueMicrotask(() => stop());
      });
    });
  }

  /** There is no second try: Safari does not fetch a part of a page again that failed once, so the page has to be loaded again. */
  fetch(): void {
    if (this.started) return;
    this.started = true;
    const { parts, model } = this.fetches;
    // The model is twenty times as large as all parts together. Side by side they share a weak
    // signal, and then the few that somebody has to wait for took more than twice as long.
    const isComing = () => new Promise<void>((resolve, reject) => {
      model(() => resolve()).then(() => resolve(), (error) => {
        reject(error);
        this.fail(error);
      });
    });
    parts((share) => {
      this.share = share;
      this.tell();
    }).then(isComing).then(() => this.become('here'), (error) => this.fail(error));
  }

  /** For whoever finds out later that something is not there. */
  fail(error: unknown): void {
    if (this.state !== 'missing') phoneLog('a part of the page did not arrive:', String(error));
    this.become('missing');
  }

  private become(state: Arrival): void {
    if (this.state === state || this.state === 'missing') return;
    this.state = state;
    this.tell();
  }

  private tell(): void {
    for (const see of this.watchers) see(this.state, this.share);
  }
}

/** The addresses of all parts of the page, which vite.config.ts writes into it. None on the development server. */
const partsOf = (page: Document): string[] => page.querySelector<HTMLMetaElement>('meta[name=parts]')?.content.split(' ').filter(Boolean) ?? [];

/** Has the browser fetch every part and keep it. public/_headers says that it may, so later it is there without a connection. */
export async function fetchParts(fetchWhole: (url: string) => Promise<unknown>, onArriving: (share: number) => void = () => {}): Promise<void> {
  const parts = partsOf(document);
  let here = 0;
  await Promise.all(parts.map((part) => fetchWhole(part).then(() => onArriving(++here / parts.length))));
}
