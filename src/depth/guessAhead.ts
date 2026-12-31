// Has the depths of all pictures guessed, beginning while the person films. Without it a scan still works, so whatever goes
// wrong here is only noted.

import type { WindowGuess } from '../shape/surface/guessed';
import type { Outline } from '../shape/shot';
import type { GuessAnswer, GuessOrder } from './guess.worker';

/** The build waits this long for a model that has not arrived by the end of filming, in ms. On a weak signal it could be minutes. */
const PATIENCE = 4000;

export class GuessAhead {
  private readonly guesses: (WindowGuess | null)[] = [];
  private readonly asked = new Set<number>();
  private worker: Worker | undefined;
  private isOpen = false;
  /** What the worker is told later, while it has to wait. */
  private later: GuessOrder[] | undefined;
  private end = () => {};
  private readonly ended = new Promise<void>((resolve) => { this.end = resolve; });

  constructor(private readonly log: (line: string) => void, start = () => new Worker(new URL('./guess.worker.ts', import.meta.url), { type: 'module' })) {
    try {
      this.worker = start();
    } catch (error) {
      this.giveUp(String(error));
      return;
    }
    this.worker.onmessage = ({ data }: MessageEvent<GuessAnswer>) => {
      if (data.type === 'log') this.log(data.line);
      else if (data.type === 'open') this.isOpen = true;
      else if (data.type === 'guesses') for (const { index, guess } of data.guesses) this.guesses[index] = guess;
      else if (data.type === 'failed') this.giveUp(data.message);
      else this.stop();
    };
    this.worker.onerror = ({ message }) => this.giveUp(message);
  }

  /** `outline` is null when the object is not in the picture. A picture that is known already is left as it was. */
  add(index: number, image: Blob, outline: Outline | null): void {
    if (this.asked.has(index)) return;
    this.asked.add(index);
    this.tell({ kind: 'picture', index, image, outline });
  }

  /** Asks for nothing new until it may go on. Outlines are more urgent, and took nearly twice as long on an iPhone beside this. */
  wait(): void {
    this.later ??= [];
  }

  goOn(): void {
    const { later } = this;
    this.later = undefined;
    later?.forEach((order) => this.tell(order));
  }

  /** That was the last picture. What is left is guessed in the background. */
  noMore(): void {
    this.goOn();
    this.tell({ kind: 'finish' });
  }

  /** By number of the picture. Those that could not be guessed are missing, and all are when the model does not arrive in time. */
  async finish(): Promise<(WindowGuess | null | undefined)[]> {
    this.noMore();
    const late = setTimeout(() => {
      if (!this.isOpen) this.giveUp('the model is not here yet');
    }, PATIENCE);
    await this.ended;
    clearTimeout(late);
    return this.guesses;
  }

  stop(): void {
    this.worker?.terminate();
    this.worker = undefined;
    this.end();
  }

  private giveUp(why: string): void {
    this.log(`no more guessed depths: ${why}`);
    this.stop();
  }

  private tell(order: GuessOrder): void {
    if (this.later) this.later.push(order);
    else this.worker?.postMessage(order);
  }
}
