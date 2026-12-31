// Looks at every picture while the person is still filming: which side of the
// object it shows, so that the page knows what is missing, and its landmarks,
// so that nobody has to wait for them afterwards.

import { LEVELS } from '../build/levels';
import type { Sightings } from '../shape/cameras/features';
import type { FeatureAnswer, FeatureJob, GuideAnswer, GuideNote } from '../shape/cameras/features.worker';
import { inHalf } from '../shape/work/half';
import type { ScanStore } from '../store/scanStore';
import { phoneLog } from '../phoneLog';
import { headingOf, type Quaternion } from './motion';
import { turnTo, type Aim, type Findings, type Look, type Place } from './sides';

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

/** All that the guide has worked out about a scan, for when it is filmed on. */
export interface GuideSoFar {
  /** In the order in which they came. */
  looks: { look: Look; picture: number }[];
  /** How the phone was held for the last of them. */
  held?: Quaternion;
  findings: Findings;
}

/** Asked for what it worked out, the worker answers at once, or it has died. */
const LEAVE_MS = 5000;

/**
 * With more pictures waiting than this, the oldest are left out, and first of
 * all those that the build may do without (half.ts). A guide that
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
  /** What `onLook` was told. */
  private looks: GuideSoFar['looks'] = [];
  private readonly clock: ReturnType<typeof setInterval>;

  /** `onLook` is told about the pictures in order. About those left out it hears only when it is clear what they show. */
  constructor(
    private readonly store: Pick<ScanStore, 'saveSightings'>,
    private readonly onLook: (look: Look, picture: number) => void = () => {},
  ) {
    try {
      this.worker = new Worker(new URL('../shape/cameras/features.worker.ts', import.meta.url), { type: 'module' });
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

  /** Goes on where the guide stopped when the scan was filmed before. Comes before any picture. */
  takeUp({ looks, held, findings }: GuideSoFar): void {
    this.looks = [...looks];
    const last = looks.at(-1);
    this.last = last && { look: last.look, held };
    this.worker?.postMessage({ kind: 'take up', findings } satisfies GuideNote);
  }

  /** Whatever is not done by now, the build does. `leave` gets what was worked out, unless the worker had died. */
  stop(leave?: (soFar: GuideSoFar) => void): void {
    clearInterval(this.clock);
    if (this.skipped) phoneLog(`the guide left out ${this.skipped} pictures, to keep up`);
    const { worker, current } = this;
    this.worker = undefined;
    this.waiting.length = 0;
    this.current = undefined;
    if (!worker) return;
    if (!leave || !this.looks.length) return worker.terminate();
    const giveUp = setTimeout(() => worker.terminate(), LEAVE_MS);
    worker.onmessage = ({ data }: MessageEvent<FeatureAnswer | GuideAnswer>) => {
      // The picture it was busy with has changed the findings, too.
      if ('look' in data && current) this.note(data.look, current);
      if (!('findings' in data)) return;
      clearTimeout(giveUp);
      worker.terminate();
      leave({ looks: this.looks, held: this.last?.held, findings: data.findings });
    };
    worker.postMessage({ kind: 'leave' } satisfies GuideNote);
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
    const waiting = this.waiting.filter(({ needed }) => !needed);
    // Never the newest, which shows where the phone is now.
    const late = waiting.slice(0, -1).sort((a, b) => Number(inHalf(a.index)) - Number(inHalf(b.index)) || a.index - b.index)
      .slice(0, Math.max(0, waiting.length - MOST_WAITING)).sort((a, b) => a.index - b.index);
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
      const guess = { ...look, side: look.side + by, heading: look.heading + by, round: false, guessed: false };
      this.looks.push({ look: guess, picture: job.index });
      this.onLook(guess, job.index);
    }
  }

  private tell(look: Look, job: Job): void {
    this.note(look, job);
    this.onLook(look, job.index);
  }

  private note(look: Look, { held, index }: Job): void {
    this.last = { look, held };
    this.looks.push({ look, picture: index });
  }

  private byPhone({ held, aim }: Job): Look {
    const { look, held: before } = this.last ?? {};
    const moved = before && held && !aim.afterPause ? turnTo(headingOf(before) * 360, headingOf(held) * 360) : 0;
    // Without any sense of direction there is no telling, so nothing may count.
    return { side: (look?.side ?? 0) + moved, heading: (look?.heading ?? 0) + moved, zero: (look?.zero ?? 0) + (aim.afterPause ? 1 : 0), stayed: false, down: look?.down ?? 0, stand: look?.stand ?? 0, unsure: !held, round: false, known: false, guessed: false, flat: false, blind: true, place: { x: 0.5, y: 0.5 } };
  }
}
