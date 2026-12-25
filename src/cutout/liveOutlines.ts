// Outlines the pictures of a scan while the person is still filming, so that
// they do not have to wait for it afterwards. Gives up quietly, because the
// build can do it too, and does the rest in the same way.

import { DownloadProblem } from '../problems';
import { lastLooks, type Tap } from './cutOutObject';
import type { SolveAhead } from '../build/solveAhead';
import type { Outline, Outliner, Pick } from './outliner';

/** Until the next try after the model did not arrive. */
const TRY_AGAIN_MS = 5000;

export interface LiveOptions {
  /** What the tap picked, when that was not known yet. */
  onPicked(pick: Pick): void;
  onOutline(picture: number, outline: Outline): void;
  /** There will be no more outlines while filming. The build makes them. */
  onGaveUp?(): void;
  /** Goes on with every picture that has its outline. */
  solving?: SolveAhead;
}

export class LiveOutlines {
  /** By number of the picture. Those before the tapped one may be missing. */
  readonly outlines: Outline[] = [];
  private readonly shots = new Map<number, Blob>();
  /** How many pictures there will be, once filming has ended. */
  private count = Infinity;
  private stopped = false;
  private wake = () => {};
  private onMore: (picture: number, outline: Outline) => void = () => {};
  private readonly ended: Promise<void>;

  /**
   * The object of `tap` is filled in once it is known. With `before` it goes on
   * with a scan that has pictures already, and perhaps outlines. It only goes
   * forward from the tapped picture. Those before it are for the build.
   */
  constructor(
    private readonly outliner: Outliner,
    readonly tap: Tap,
    readonly options: LiveOptions,
    before: { pictures: Blob[]; outlines: (Outline | undefined)[] } = { pictures: [], outlines: [] },
  ) {
    const { pictures, outlines } = before;
    const missing = pictures.findIndex((_, i) => i >= tap.picture && !outlines[i]);
    const done = tap.object ? (missing < 0 ? pictures.length : missing) : tap.picture;
    outlines.slice(0, done).forEach((outline, i) => {
      if (!outline) return;
      this.outlines[i] = outline;
      options.solving?.outline(i, pictures[i], outline);
    });
    pictures.slice(done).forEach((picture, i) => this.shots.set(done + i, picture));
    this.ended = this.run(pictures, done).catch((error) => {
      if (this.stopped) return;
      console.warn('Outlining while filming failed', error);
      this.stopped = true;
      this.shots.clear();
      outliner.close(); // Whatever went wrong, the camera can use the memory.
      options.onGaveUp?.();
    });
  }

  /** More outlines may come. */
  get isRunning(): boolean {
    return !this.stopped;
  }

  /** They may come in any order. */
  add(index: number, picture: Blob): void {
    if (this.stopped) return;
    this.shots.set(index, picture);
    this.wake();
  }

  /** Settles when all pictures have an outline, or when it has given up. */
  finish(count: number, onMore: (picture: number, outline: Outline) => void = () => {}): Promise<void> {
    this.count = count;
    this.onMore = onMore;
    this.wake();
    return this.ended;
  }

  stop(): void {
    this.options.solving?.stop();
    this.stopped = true;
    this.shots.clear();
    this.wake();
  }

  /** `done` is the first picture that still needs an outline, or the tapped one. */
  private async run(pictures: Blob[], done: number): Promise<void> {
    const { outliner, tap } = this;
    const from = tap.picture;
    if (done > from) {
      if (!(await this.open())) return;
      const before = Array.from({ length: done - 1 - from }, (_, i) => from + 1 + i);
      await outliner.begin(tap.object!, { index: from, picture: pictures[from] }, lastLooks(before, pictures, this.outlines));
      return this.follow(done);
    }
    const first = await this.arrival(from);
    if (!first) return;
    if (!(await this.open())) return;
    if (!tap.object) {
      const pick = await outliner.pick(first, tap);
      if (this.stopped) return;
      // The build says so.
      if (!pick) return this.stop();
      tap.object = pick.object;
      this.options.onPicked(pick);
    }
    this.keep(first, (await outliner.begin(tap.object, first))!);
    await this.follow(from + 1);
  }

  private async follow(from: number): Promise<void> {
    const { outliner } = this;
    for (let index = from; ; index++) {
      const shot = await this.arrival(index);
      if (!shot) return;
      const outline = await outliner.next(shot);
      if (this.stopped) return;
      this.keep(shot, outline);
    }
  }

  /** False when it was stopped, or filming has ended, before the model arrived. */
  private async open(): Promise<boolean> {
    while (!this.stopped) {
      try {
        await this.outliner.open();
        return !this.stopped;
      } catch (error) {
        if (!(error instanceof DownloadProblem)) throw error;
        // The build tries again too, and tells the person when it fails.
        if (this.count < Infinity) return false;
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, TRY_AGAIN_MS);
          this.wake = () => { if (this.stopped || this.count < Infinity) { clearTimeout(timer); resolve(); } };
        });
      }
    }
    return false;
  }

  /** Undefined when there will be no such picture. */
  private async arrival(index: number): Promise<{ index: number; picture: Blob } | undefined> {
    while (!this.stopped && index < this.count) {
      const picture = this.shots.get(index);
      if (picture) {
        this.shots.delete(index);
        return { index, picture };
      }
      await new Promise<void>((resolve) => { this.wake = resolve; });
    }
    return undefined;
  }

  private keep({ index, picture }: { index: number; picture: Blob }, outline: Outline): void {
    this.outlines[index] = outline;
    this.options.solving?.outline(index, picture, outline);
    this.options.onOutline(index, outline);
    this.onMore(index, outline);
  }
}
