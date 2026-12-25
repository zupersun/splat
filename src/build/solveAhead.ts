// Hands every picture to the worker that will find the cameras, as soon as its
// outline is there. While the person films, that worker finds out what it can,
// see pictureWork.ts, so that less is left to do afterwards.

import { handsNear, type Surroundings } from '../cutout/hands';
import type { Outline } from '../cutout/outliner';
import { phoneLog } from '../phoneLog';
import type { Quaternion } from '../capture/motion';
import type { Sightings } from '../shape/features';
import { LEVELS } from './levels';
import type { Message, Note } from './object.worker';
import { newWorker } from './runJob';

/** With so many pictures and the outline model still open, finding the cameras took 0.95 to 1.0 GB in Safari's engine, and every picture adds to that. */
export const ROOM_FOR_MODEL = 40;

export class SolveAhead {
  private worker: Worker | undefined;
  /** Per picture, what surrounds the object. */
  private readonly around: (Surroundings | null)[] = [];

  constructor() {
    try {
      this.worker = newWorker();
    } catch {
      return; // Then the build does it all.
    }
    this.worker.onmessage = ({ data }: MessageEvent<Message>) => { if (data.type === 'log') phoneLog(data.line); };
    this.worker.onerror = ({ message }) => {
      phoneLog('working ahead stopped:', message);
      this.stop();
    };
  }

  outline(index: number, picture: Blob, { mask, width, height, around }: Outline): void {
    this.around[index] = around;
    this.tell({ kind: 'picture', index, given: { picture, outline: mask && { mask, width, height }, solvePixels: LEVELS[0].solvePixels } });
  }

  /** What stands out in a picture. They must come in filming order, though some may be left out. */
  sightings(index: number, sightings: Sightings): void {
    this.tell({ kind: 'sightings', index, sightings });
  }

  /** The scan is probably over. `turns` says for each picture how the phone was held, `pauses` which came first after a pause. */
  perhapsAll(turns: (Quaternion | undefined)[], pauses: number[]): void {
    if (turns.length !== this.around.length || turns.length > ROOM_FOR_MODEL) return;
    this.tell({ kind: 'perhaps all', hands: handsNear(Array.from(this.around, (one) => one ?? null)), turns, pauses });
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
    this.take()?.terminate();
  }
}
