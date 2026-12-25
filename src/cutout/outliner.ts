// The page's side of the outline worker. The model stays open from the moment
// the person starts until it is closed, because opening it takes a while.

import { DownloadProblem } from '../problems';
import type { After, Answer, Message, Method, Numbered, Outline, Pick, Question } from './cutout.worker';
import type { Picked } from './engine';
import { CUTOUT_FILES, fetchAhead, SEGMENTER_FILES, TRACKER_FILES } from './files';
import type { Point } from './masks';
import { trackerSupported } from './tracker';

export type { Method, Numbered, Outline, Pick } from './cutout.worker';

/** Ways of outlining, best first. The segmenter fails now and then for no clear reason, and then works the second time. */
export const methods = (): Method[] => (trackerSupported() ? ['tracker', 'tracker without graphics chip'] : ['segmenter', 'segmenter']);

/** Fetching the models takes this share of getting ready, at least the first time. */
const ARRIVING = 0.8;
/** The work reports every time it has looked at a picture, so this much silence means it has died. */
export const SILENCE_MS = 45_000;

let ahead: Promise<void> | undefined;
let onArriving = (_share: number) => {};
/** The files are fetched once, however many ask for them. After a failure, the next to ask tries again. */
function files(): Promise<void> {
  return (ahead ??= fetchAhead(new URL(CUTOUT_FILES, location.href).href, trackerSupported() ? TRACKER_FILES : SEGMENTER_FILES, (share) => onArriving(share)).catch((error) => {
    ahead = undefined;
    throw error;
  }));
}

/** Fetches the outline model before anybody needs it. */
export function fetchModel(tell: (share: number) => void): Promise<void> {
  onArriving = tell;
  return files();
}

interface Waiting {
  resolve(answer: never): void;
  reject(error: unknown): void;
}

export class Outliner {
  /** Told how far opening the model has got, 0 to 1. */
  onLoading: (share: number) => void = () => {};
  private worker: Worker | undefined;
  private opening: Promise<Method> | undefined;
  private readonly waiting: Waiting[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** How often it has been closed. */
  private closed = 0;
  private wanted = true;
  private holds = 0;

  /**
   * Gets the model ready. When it is open already, whatever the method, it stays
   * as it is. Fails with a DownloadProblem when there is no connection to fetch it.
   */
  open(method = methods()[0]): Promise<Method> {
    if (this.opening) return this.opening;
    const opening = this.start(method).catch((error) => {
      if (this.opening === opening) this.close(error);
      throw error;
    });
    return (this.opening = opening);
  }

  /** What a tap picks. See the worker. */
  pick(shot: Numbered, tap: Point, object?: Picked, only = false): Promise<Pick | null> {
    return this.ask({ do: 'pick', shot, tap, object, only });
  }

  begin(object: Picked, shot: Numbered, after?: After): Promise<Outline | null> {
    return this.ask({ do: 'begin', object, shot, after });
  }

  next(shot: Numbered): Promise<Outline> {
    return this.ask({ do: 'next', shot });
  }

  /** Whether the model stays open while there is nothing to do. It takes about 300 MB. */
  set keepOpen(wanted: boolean) {
    this.wanted = wanted;
    this.rest();
  }

  /** Keeps it open in any case, until the returned function is called. */
  hold(): () => void {
    this.holds++;
    return () => {
      this.holds--;
      this.rest();
    };
  }

  private rest(): void {
    if (!this.wanted && !this.holds && !this.waiting.length) this.close();
  }

  /** Frees all of its memory. Whatever was still asked fails. It can be opened again. */
  close(reason: unknown = new Error('The outline model was closed')): void {
    this.closed++;
    this.worker?.terminate();
    this.worker = this.opening = undefined;
    clearTimeout(this.timer);
    document.removeEventListener('visibilitychange', this.watch);
    for (const { reject } of this.waiting.splice(0)) reject(reason);
  }

  private async start(method: Method): Promise<Method> {
    onArriving = (share) => this.onLoading(share * ARRIVING);
    const { closed } = this;
    await files();
    if (this.closed !== closed) throw new Error('The outline model was closed');
    const worker = new Worker(new URL('./cutout.worker.ts', import.meta.url), { type: 'module' });
    this.worker = worker;
    // Without a message, it was the worker's own file that did not arrive.
    worker.onerror = ({ message }) => this.close(message ? new Error(message) : new DownloadProblem('The outline worker could not start'));
    worker.onmessage = ({ data }: MessageEvent<Message>) => this.hear(data);
    document.addEventListener('visibilitychange', this.watch);
    await this.ask({ do: 'open', method, files: new URL(CUTOUT_FILES, location.href).href });
    return method;
  }

  private ask<Q extends Question>(question: Q): Promise<Answer[Q['do']]> {
    const { worker } = this;
    if (!worker) return Promise.reject(new Error('The outline model is not open'));
    return new Promise((resolve, reject) => {
      this.waiting.push({ resolve, reject });
      worker.postMessage(question);
      if (this.waiting.length === 1) this.watch();
    });
  }

  /** The worker answers in the order it was asked. */
  private hear(message: Message): void {
    if (message.type === 'loading') this.onLoading(ARRIVING + message.share * (1 - ARRIVING));
    else if (message.type === 'answer') this.waiting.shift()?.resolve(message.answer as never);
    else if (message.type === 'failed') this.waiting.shift()?.reject(message.download ? new DownloadProblem(message.message) : new Error(message.message));
    this.watch();
    this.rest();
  }

  /** Work waiting for a graphics chip that has gone away waits forever. Hidden pages are paused by the phone, so silence means nothing there. */
  private readonly watch = (): void => {
    clearTimeout(this.timer);
    if (!this.waiting.length || document.hidden) return;
    this.timer = setTimeout(() => this.close(new Error('The outline model stopped responding')), SILENCE_MS);
  };
}
