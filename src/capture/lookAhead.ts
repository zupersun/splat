// Looks at every picture while the person is still filming: which side of the
// object it shows, so that the page knows what is missing, and its landmarks,
// so that nobody has to wait for them afterwards.

import { LEVELS } from '../build/levels';
import type { Sightings } from '../shape/features';
import type { FeatureAnswer, FeatureJob } from '../shape/features.worker';
import type { ScanStore } from '../store/scanStore';
import { phoneLog } from '../phoneLog';
import { headingOf, type Quaternion } from './motion';
import { turnTo, type Aim, type Look, type Place } from './sides';

interface Job {
  scanId: number;
  index: number;
  picture: Blob;
  held?: Quaternion;
  aim: Aim;
  /** Without this one, those after it would be misunderstood. */
  needed: boolean;
  /** Its landmarks, when they were found before. */
  known?: Sightings;
}

/** What is known about a picture from storage. Those come all at once and are not late. */
export interface FilmedBefore {
  sightings?: Sightings;
}

/**
 * With more pictures waiting than this, the oldest are left out. A guide that
 * is ten pictures late keeps asking for sides that were just filmed, and the
 * scan cannot tell that it is done. The build finds their landmarks itself.
 */
const MOST_WAITING = 2;
/**
 * A picture takes a phone under a second, and a slow one a few. After this
 * much silence the worker has died without a word. Only seconds in which the
 * page was in view count, because a hidden one stands still.
 */
const SILENCE_SECONDS = 15;

export class LookAhead {
  private worker: Worker | undefined;
  private readonly waiting: Job[] = [];
  private current: Job | undefined;
  private last: { look: Look; held?: Quaternion } | undefined;
  private skipped = 0;
  /** Left out since the last look. */
  private leftOut: Job[] = [];
  /** Where outlines found the object, for pictures that the worker has not been told about. */
  private places: Place[] = [];
  private silent = 0;
  private readonly clock: ReturnType<typeof setInterval>;

  /** `onLook` is told about the pictures in order. About those left out it hears only when it is clear what they show. */
  constructor(
    private readonly store: Pick<ScanStore, 'saveSightings'>,
    private readonly onLook: (look: Look, picture: number) => void = () => {},
  ) {
    try {
      this.worker = new Worker(new URL('../shape/features.worker.ts', import.meta.url), { type: 'module' });
      this.worker.onerror = () => this.fail();
    } catch {
      // Then the build does it.
    }
    this.clock = setInterval(() => {
      this.silent = this.current && !document.hidden ? this.silent + 1 : 0;
      if (this.silent < SILENCE_SECONDS) return;
      phoneLog('the guide stopped answering');
      this.fail();
    }, 1000);
  }

  /** Pictures that were not looked at yet. */
  get behind(): number {
    return this.waiting.length + (this.current ? 1 : 0);
  }

  add(scanId: number, index: number, picture: Blob, aim: Aim = {}, held?: Quaternion, before?: FilmedBefore): void {
    this.waiting.push({ scanId, index, picture, aim, held, needed: !!before || !!aim.tap || !!aim.afterPause, known: before?.sightings });
    this.next();
  }

  /** An outline has shown where the object is in one of the pictures. */
  outlined(place: Place): void {
    this.places.push(place);
  }

  /** Whatever is not done by now, the build does. */
  stop(): void {
    clearInterval(this.clock);
    if (this.skipped) phoneLog(`the guide left out ${this.skipped} pictures, to keep up`);
    this.worker?.terminate();
    this.worker = undefined;
    this.waiting.length = 0;
    this.current = undefined;
  }

  /** The scan goes on without landmarks, by the phone's sense of direction alone. */
  private fail(): void {
    this.worker?.terminate();
    this.worker = undefined;
    if (this.current) this.tell(this.byPhone(this.current), this.current);
    this.current = undefined;
    this.next();
  }

  private next(): void {
    if (this.current) return;
    const { worker } = this;
    if (worker) this.keepUp();
    const job = this.waiting.shift();
    if (!job) return;
    if (!worker) {
      this.tell(this.byPhone(job), job);
      return this.next();
    }
    this.current = job;
    this.silent = 0;
    worker.onmessage = ({ data }: MessageEvent<FeatureAnswer>) => {
      this.current = undefined;
      if ('sightings' in data) {
        this.tellLeftOut(data.look, job);
        this.tell(data.look, job);
        // No space left, most likely. The pictures matter more.
        if (!job.known) this.store.saveSightings(job.scanId, job.index, data.sightings).catch(() => {});
      } else this.tell(this.byPhone(job), job);
      this.next();
    };
    const { picture, held, index, known: ahead } = job;
    const aim: Aim = { ...job.aim, picture: index, outlined: this.places.filter((place) => place.picture <= index) };
    this.places = this.places.filter((place) => place.picture > index);
    worker.postMessage({ kind: 'sightings', picture, aim, held, ahead, solvePixels: LEVELS[0].solvePixels } satisfies FeatureJob);
  }

  private keepUp(): void {
    const late = this.waiting.filter(({ needed }) => !needed).slice(0, -MOST_WAITING);
    for (const job of late) this.waiting.splice(this.waiting.indexOf(job), 1);
    this.skipped += late.length;
    this.leftOut.push(...late);
  }

  /** While the object lies still, the phone's direction says which sides the pictures show that were left out before this look. */
  private tellLeftOut(look: Look, { held, aim, index }: Job): void {
    const { last } = this;
    // Newer ones have to wait, while it still goes through those of an earlier scan.
    const leftOut = this.leftOut.filter((job) => job.index < index);
    this.leftOut = this.leftOut.filter((job) => job.index > index);
    if (!last || !held || aim.afterPause || last.look.unsure || look.unsure || look.stand !== last.look.stand) return;
    for (const job of leftOut) {
      if (!job.held) continue;
      const by = turnTo(headingOf(held) * 360, headingOf(job.held) * 360);
      this.onLook({ ...look, side: look.side + by, heading: look.heading + by, round: false, guessed: false }, job.index);
    }
  }

  private tell(look: Look, { held, index }: Job): void {
    this.last = { look, held };
    this.onLook(look, index);
  }

  private byPhone({ held, aim }: Job): Look {
    const { look, held: before } = this.last ?? {};
    const moved = before && held && !aim.afterPause ? turnTo(headingOf(before) * 360, headingOf(held) * 360) : 0;
    // Without any sense of direction there is no telling, so nothing may count.
    return { side: (look?.side ?? 0) + moved, heading: (look?.heading ?? 0) + moved, zero: (look?.zero ?? 0) + (aim.afterPause ? 1 : 0), stayed: false, down: look?.down ?? 0, stand: look?.stand ?? 0, unsure: !held, round: false, known: false, guessed: false, flat: false, blind: true, place: { x: 0.5, y: 0.5 } };
  }
}
