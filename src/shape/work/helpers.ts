// The crew that has a worker for each helper.

import type { Crew, Piece } from './crew';
import type { Answer, Order } from './crew.worker';
import { askOrReplace } from './patience';

/** iPhones have two fast processor cores and four slow ones. */
const HELPERS = 3;

export class Helpers implements Crew {
  private workers: Worker[];
  private briefing: Order | undefined;
  /** What each of them does last, so that whoever asks for more meanwhile waits for it. */
  private last: Promise<void>[];

  constructor(count = HELPERS) {
    this.workers = Array.from({ length: count }, () => this.start());
    this.last = this.workers.map(() => Promise.resolve());
  }

  private start(): Worker {
    const worker = new Worker(new URL('./crew.worker.ts', import.meta.url), { type: 'module' });
    if (this.briefing) worker.postMessage(this.briefing);
    return worker;
  }

  brief: Crew['brief'] = (sides) => {
    this.briefing = { kind: 'sides', sides };
    for (const worker of this.workers) worker.postMessage(this.briefing);
  };

  /** Whoever is done takes the next piece, so the slow cores get fewer. Does not wait for those that are busy with something else. */
  all: Crew['all'] = (pieces: Piece[]) => new Promise((resolve, reject) => {
    const outcomes: unknown[] = [];
    let next = 0;
    let left = pieces.length;
    if (!left) resolve([] as never);
    this.each(() => {
      if (next >= pieces.length) return undefined;
      const i = next++;
      return [pieces[i], (outcome) => {
        outcomes[i] = outcome;
        if (!--left) resolve(outcomes as never);
      }];
    }).catch(reject);
  });

  /** The same for work that is only decided on when somebody is free for it. `next` gives a piece and what to do with its outcome, or nothing when all is done. */
  async each(next: () => [Piece, (outcome: unknown) => void] | undefined): Promise<void> {
    await Promise.all(
      this.workers.map((_, n) => {
        const renew = () => (this.workers[n] = this.start());
        const done = this.last[n].then(async () => {
          for (let job = next(); job; job = next()) {
            const [piece, use] = job;
            use((await askOrReplace(this.workers[n], renew, (worker) => ask(worker, piece))).answer);
          }
        });
        this.last[n] = done.catch(() => {});
        return done;
      }),
    );
  }

  end(): void {
    for (const worker of this.workers) worker.terminate();
  }
}

function ask(worker: Worker, piece: Piece): Promise<unknown> {
  return new Promise((resolve, reject) => {
    worker.onmessage = ({ data }: MessageEvent<Answer>) => ('problem' in data ? reject(new Error(data.problem)) : resolve(data.outcome));
    worker.onerror = ({ message }) => reject(new Error(message || 'A helper could not start'));
    worker.postMessage(piece satisfies Order);
  });
}
