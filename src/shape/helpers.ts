// The crew that has a worker for each helper.

import type { Crew, Piece } from './crew';
import type { Answer, Order } from './crew.worker';
import { askOrReplace } from './patience';

/** iPhones have two fast processor cores and four slow ones. */
const HELPERS = 3;

export class Helpers implements Crew {
  private workers: Worker[];
  private briefing: Order | undefined;

  constructor(count = HELPERS) {
    this.workers = Array.from({ length: count }, () => this.start());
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

  /** Whoever is done takes the next piece, so the slow cores get fewer. */
  all: Crew['all'] = async (pieces: Piece[]) => {
    const outcomes: unknown[] = [];
    let next = 0;
    await Promise.all(
      this.workers.map(async (_, n) => {
        while (next < pieces.length) {
          const i = next++;
          const renew = () => (this.workers[n] = this.start());
          outcomes[i] = (await askOrReplace(this.workers[n], renew, (worker) => ask(worker, pieces[i]))).answer;
        }
      }),
    );
    return outcomes as never;
  };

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
