// Finds the cameras before the scan has ended. Whoever is done holds still for
// some seconds until the page is sure of that. If no other picture comes, the
// cameras are known by then. If one does, all of this was for nothing, and it is
// done again later.

import type { SolvedObject, SolveInput } from '../fromScan';
import type { PictureWork } from './pictureWork';

export class Rehearsal {
  /** What to begin with once the one before has stopped. */
  private next: Parameters<Rehearsal['begin']> | undefined;
  private current: { about: string; stop: AbortController; isSolving: boolean; outcome: Promise<{ solved: SolvedObject | null } | null> } | undefined;

  constructor(
    private readonly work: PictureWork,
    private readonly solve: (input: SolveInput, signal: AbortSignal) => Promise<SolvedObject | null>,
  ) {}

  /** With what is known about each picture so far. */
  begin(hands: boolean[], turns: SolveInput['turns'], pauses?: number[]): void {
    if (this.current?.stop.signal.aborted) this.next = [hands, turns, pauses];
    if (this.current) return;
    const stop = new AbortController();
    const run = async () => {
      const input = await this.work.known(hands, turns, pauses, stop.signal);
      if (!input || stop.signal.aborted) {
        if (this.current?.stop === stop) this.current = undefined;
        return null;
      }
      current.isSolving = true;
      return { solved: await this.solve(input, stop.signal) };
    };
    const current = { about: textOf({ hands, turns, pauses }), stop, isSolving: false, outcome: Promise.resolve<{ solved: SolvedObject | null } | null>(null) };
    this.current = current;
    current.outcome = run().catch(() => null);
  }

  /** Another picture is there. */
  drop(): void {
    const { current } = this;
    this.next = undefined;
    if (!current || current.stop.signal.aborted) return;
    current.stop.abort(new Error('Another picture came'));
    void current.outcome.then(() => {
      if (this.current === current) this.current = undefined;
      this.work.goOnFilming();
      const { next } = this;
      this.next = undefined;
      if (next) this.begin(...next);
    });
  }

  /**
   * What was found, if it was for exactly this. It may still be busy with it. Null when the build has to begin anew.
   * While it still waits for pictures to be read, one after the other, the build does that faster.
   */
  async take(input: SolveInput): Promise<{ solved: SolvedObject | null } | null> {
    const { current } = this;
    this.next = undefined;
    if (!current) return null;
    const same = current.isSolving && !current.stop.signal.aborted && current.about === textOf(input) && this.work.isAbout(input);
    if (!same) current.stop.abort(new Error('The scan is another one'));
    const outcome = await current.outcome;
    return same ? outcome : null;
  }
}

const textOf = ({ hands, turns, pauses = [] }: Pick<SolveInput, 'hands' | 'turns' | 'pauses'>) => JSON.stringify([hands, turns, pauses]);
