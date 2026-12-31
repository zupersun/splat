// Hands every picture to the worker that will find the cameras, as soon as its
// outline is there. While the person films, that worker finds out what it can,
// see pictureWork.ts, so that less is left to do afterwards.

import { handsNear, type Surroundings } from '../cutout/hands';
import type { Outline } from '../cutout/outliner';
import type { GuessAhead } from '../depth/guessAhead';
import { startGuessing } from '../depth/trial';
import { phoneLog } from '../phoneLog';
import type { Quaternion } from '../capture/motion';
import type { Sightings } from '../shape/cameras/features';
import { mostly } from '../shape/work/half';
import { LEVELS, ROOM_TO_REHEARSE } from './levels';
import type { Message, Note } from './object.worker';
import { newWorker } from './runJob';

/** With more pictures than this waiting for their outline, nothing else gets the graphics chip. */
const KEEPING_UP = 1;

export class SolveAhead {
  private worker: Worker | undefined;
  /** Per picture, what surrounds the object. */
  private readonly around: (Surroundings | null)[] = [];
  private isTurned = false;
  private isOver = false;

  constructor(scanId: number, readonly guessing: GuessAhead | undefined = startGuessing()) {
    try {
      this.worker = newWorker();
    } catch {
      return; // Then the build does it all.
    }
    this.worker.onmessage = ({ data }: MessageEvent<Message>) => { if (data.type === 'log') phoneLog(data.line); };
    this.worker.onerror = ({ message }) => {
      phoneLog('working ahead stopped:', message);
      this.stopSolving();
    };
    this.tell({ kind: 'scan', scanId });
  }

  /** A picture whose outline comes later. */
  waiting(index: number, picture: Blob): void {
    this.tell({ kind: 'waiting', index, waiting: { picture, solvePixels: LEVELS[0].solvePixels } });
  }

  /** `behind` is how many pictures still wait for theirs. */
  outline(index: number, picture: Blob, { mask, width, height, around }: Outline, behind = 0): void {
    if (this.isOver || behind > KEEPING_UP) this.guessing?.wait();
    else this.guessing?.goOn();
    this.around[index] = around;
    this.guessing?.add(index, picture, mask && { mask, width, height });
    this.tell({ kind: 'picture', index, given: { picture, outline: mask && { mask, width, height }, solvePixels: LEVELS[0].solvePixels } });
  }

  /** What stands out in a picture. They must come in filming order, though some may be left out. */
  sightings(index: number, sightings: Sightings): void {
    this.tell({ kind: 'sightings', index, sightings });
  }

  /** The object was turned, as far as the guide can tell. */
  turned(): void {
    if (this.isTurned) return;
    this.isTurned = true;
    this.tell({ kind: 'turned' });
  }

  /** The scan is probably over. `turns` says for each picture how the phone was held, `pauses` which came first after a pause. */
  perhapsAll(turns: (Quaternion | undefined)[], pauses: number[]): void {
    if (turns.length !== this.around.length || mostly(turns.length, this.isTurned) > ROOM_TO_REHEARSE) return;
    this.tell({ kind: 'perhaps all', hands: handsNear(Array.from(this.around, (one) => one ?? null)), turns, pauses });
  }

  /** Filming is over. What is still to be read is read while the page changes over to the build. */
  over(): void {
    this.isOver = true;
    this.guessing?.wait();
    this.tell({ kind: 'over' });
  }

  private tell(note: Note): void {
    this.worker?.postMessage(note);
  }

  /** The worker, for the rest of the work. From then on it is up to the caller to end it. */
  take(): Worker | undefined {
    const { worker } = this;
    this.worker = undefined;
    return worker;
  }

  stop(): void {
    this.guessing?.stop();
    this.stopSolving();
  }

  private stopSolving(): void {
    this.take()?.terminate();
  }
}
