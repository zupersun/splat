const QUICK = 350;
const CLOSE = 40;

/** Spots two quick taps in the same place. The browser's own event does not fire on every phone. */
export class DoubleTap {
  private last: { x: number; y: number; time: number } | null = null;

  /** Call for each tap, with its time in milliseconds. True when it is the second of a pair. */
  tap(x: number, y: number, time: number): boolean {
    const { last } = this;
    const second = last !== null && time - last.time < QUICK && Math.hypot(x - last.x, y - last.y) < CLOSE;
    this.last = second ? null : { x, y, time };
    return second;
  }
}
