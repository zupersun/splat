// What can be found out about the pictures of a scan before all of them are
// there: what stands out in each, and what looks alike in any two. It begins
// while the person films. When it is done makes no difference to the outcome,
// and whatever is missing in the end is done then.

import { ask, PHONE_LENS, readFeatures, startReader, type RoomPairs, type SolvedScan } from '../cameras/cameras';
import type { LookAlike, PictureFeatures, Sightings } from '../cameras/features';
import type { FeatureAnswer } from '../cameras/features.worker';
import type { Piece } from './crew';
import { inHalf, isLong } from './half';
import { Helpers } from './helpers';
import type { KeptPairs, Keeper } from './kept';
import { Matcher } from '../cameras/match';
import { FEWEST, pairToCheck, type PairToCheck } from '../cameras/pairCheck';
import { within } from './patience';
import { nearInTime, type Compared } from '../positions/positions';
import { withFocal, type CutOut, type CutShot, type Lens, type Outline } from '../shot';
import type { SolvedObject, SolveInput } from '../fromScan';
import { STILL } from '../vec';

export interface WorkInput {
  pictures: Blob[];
  /** Per picture, what was found in it ahead of time. */
  sightings: (Sightings | undefined)[];
  outlines: (Outline | null)[];
  /** Longest side of the pictures while the cameras are found. */
  solvePixels: number;
}

export interface Work {
  features: (PictureFeatures | null)[];
  pairs: RoomPairs;
  /** What looks alike in pictures that were taken one soon after the other. */
  compared: Promise<Compared>;
}

export interface Given {
  picture: Blob;
  outline: Outline | null;
  solvePixels: number;
}

/** Features there is room for on the graphics chip to begin with. A picture has up to 2500. */
const ROOM = 40 * 2500;
/** Splat.js compares each picture with this many after it, and then with every other one. While there are few, with all. */
const ALL_OF = 30;
const WINDOW = 20;
const mayBeAsked = (a: number, b: number) => b < ALL_OF || b - a <= WINDOW || (b - a) % 2 === 0;
/** How much more alike a match must look than the next best one. Splat.js asks for this. */
const RATIO = 0.8;

/** Pairs that a helper checks in one go. */
const LOT = 24;

/** They stay in memory next to the pictures that are compared, at 2 MB each, or up to 4 with a thin part that sticks out. */
const MOST_CUT = 40;
/** Their size, as a share of that in which pictures are read. See LEVELS, where sharpPixels is the same. */
const SHARP = 0.75;

const keyOf = (a: number, b: number) => a * 1000 + b;
const inOrder = (a: number, b: number): [number, number] => (a < b ? [a, b] : [b, a]);

/** What a finished build of fewer pictures found. */
export interface Before {
  solved: SolvedScan;
  /** The pictures it looked at. */
  used: Set<number>;
  /** How many there were. */
  pictures: number;
}

/** Pictures to read, and what is known about them. */
interface Rest {
  count: number;
  given(picture: number): Given | undefined;
  sightings: (Sightings | undefined)[];
  wanted(picture: number): boolean;
}

const restOf = (input: WorkInput, wanted: Rest['wanted']): Rest => ({ count: input.pictures.length, given: (i) => givenIn(input, i), sightings: input.sightings, wanted });

/** How many read what is left, when nothing else goes on. */
const SPARE = 2;

/** Pictures that are being cut out for the shape. */
interface Cutting {
  cut: CutOut;
  /** By number of the picture, as it is cut out. */
  outlines: (Outline | null)[];
  /** Those to cut out yet, and those that a helper is busy with. */
  left: Set<number>;
  busy: Set<number>;
  /** Those that somebody waits for. */
  needed: number[] | undefined;
  done: Promise<void>;
}

const aborted = (signal: AbortSignal) => new Promise<never>((_, reject) => {
  if (signal.aborted) reject(signal.reason);
  signal.addEventListener('abort', () => reject(signal.reason), { once: true });
});

export class PictureWork {
  /** By number of the picture. */
  private readonly given = new Map<number, Given>();
  private readonly sightings: (Sightings | undefined)[] = [];
  /** Pictures that have no outline yet. */
  private readonly waiting = new Map<number, Omit<Given, 'outline'>>();
  /** Those of them that somebody is looking at already. */
  private readonly ahead = new Set<number>();
  private features: (PictureFeatures | null | undefined)[] = [];
  private matches = new Map<number, number[]>();
  /** For pairs with enough matches, which of them one motion of the camera explains. */
  private checked = new Map<number, Int32Array | null>();
  private compared: Promise<Map<string, ReturnType<Compared>>>[] = [];
  private working: Promise<void> | undefined;
  private reader: Worker | undefined;
  /** The picture that it is busy with. */
  private reading: number | undefined;
  /** The newest comparing. One begins when the one before is done. */
  private relating: Promise<unknown> = Promise.resolve();
  /** Until it is known what an earlier build left. */
  private opening: Promise<void> | undefined;
  private helper: Helpers | undefined;
  private helping: Promise<unknown> = Promise.resolve();
  /** What was found in pictures that came without sightings. */
  private readonly unsaved = new Map<number, Sightings>();
  private matcher: Promise<Matcher> | undefined;
  /** The number the matcher knows a picture by. */
  private numbers = new Map<number, number>();
  private filming = true;
  /** Milliseconds while filming, for the log. */
  private readonly spent = { reading: 0, comparing: 0 };
  private cutting: Cutting | undefined;
  /** Begins cutting out for a lens that was known while the person still filmed. */
  private cutLater: (() => void) | undefined;
  /** Filming has ended. */
  private isOver = false;
  /** So many wait for the helpers, or have them. */
  private asked = 0;
  /** Half of the pictures were tried and were not enough. */
  needsAll = false;
  /** The object was turned, as far as the guide can tell. */
  isTurned = false;
  /** What half of the pictures gave, when that was not enough by itself. */
  half: (SolvedObject & { felt: boolean }) | undefined;
  /** The others can wait. */
  private onlyHalf = false;
  private keeper: Keeper | undefined;
  /** What an earlier build left there. */
  private left: KeptPairs | undefined;
  /** Of what was found in each picture, see KeptPicture. */
  private ids: (number | undefined)[] = [];
  /** Pictures as the earlier build saw them. What it found out about any two of these holds. */
  private readonly asBefore = new Set<number>();
  /** Pictures that were compared with those just before and after them. */
  private readonly beside = new Set<number>();
  private saving: Promise<unknown> = Promise.resolve();
  /** What the spare readers go through, and who they are. */
  private rest: Rest | undefined;
  private readonly spare = new Set<{ reader: Worker; done: Promise<void> }>();
  private spareFailed = false;
  private onRead = () => {};
  private onNext = () => {};
  /** Readers that wait for the next outline. */
  private idle: (() => void)[] = [];
  /** Pictures that somebody is reading just now. */
  private readonly taken = new Map<number, Given>();
  /** Those that could not be read at the first try. */
  private readonly tooHard = new Set<number>();

  constructor(private readonly log: (line: string) => void) {}

  /** Where earlier builds of this scan left what they found, and where this one does. Comes before the pictures. */
  keepIn(keeper: Keeper): void {
    this.keeper = keeper;
    this.opening = this.working = this.fromKeeper(() => keeper.pairs()).then((left) => {
      this.left = left;
      this.working = undefined;
      if (this.filming && this.next() !== undefined) this.goOn();
    });
  }

  /** Undefined when storage has nothing, or fails. */
  private async fromKeeper<T>(ask: () => Promise<T | undefined>): Promise<T | undefined> {
    if (!this.keeper) return undefined;
    try {
      return await within(ask());
    } catch (error) {
      this.log(`nothing is kept: ${error}`);
      this.keeper = undefined; // It would not get better, and each wait is long.
      return undefined;
    }
  }

  private keep(save: (keeper: Keeper) => Promise<void>): void {
    this.saving = this.saving.then(() => this.fromKeeper(() => save(this.keeper!)));
  }

  /** What was found in a picture is new. */
  private keepPicture(index: number, { outline, solvePixels }: Given): void {
    const features = this.features[index];
    if (!features) return;
    const id = (this.ids[index] = Date.now() + Math.random());
    this.keep((keeper) => keeper.savePicture(index, { id, outline, solvePixels, features }));
  }

  /** Whether an earlier build left the picture, read in the same way. */
  private async recall(index: number, { outline, solvePixels }: Given): Promise<boolean> {
    const kept = await this.fromKeeper(async () => {
      const found = await this.keeper!.picture(index);
      // Storage may be cleared while this is still needed, and the blob with it.
      return found && { ...found, features: { ...found.features, gray: new Blob([await found.features.gray.arrayBuffer()]) } };
    });
    if (!kept || kept.solvePixels !== solvePixels || !sameOutline(kept.outline, outline)) return false;
    this.features[index] = kept.features;
    this.ids[index] = kept.id;
    const { left } = this;
    if (left?.ids[index] !== kept.id) return true;
    const alike = new Map<string, LookAlike[]>();
    for (const other of this.asBefore) {
      const [a, b] = inOrder(index, other);
      const key = keyOf(a, b);
      if (left.matches.has(key)) this.matches.set(key, Array.from(left.matches.get(key)!));
      if (left.checked.has(key)) this.checked.set(key, left.checked.get(key)!);
      for (const name of [`object ${a} ${b}`, `room ${a} ${b}`]) if (left.compared.has(name)) alike.set(name, inPairs(left.compared.get(name)!));
    }
    this.compared.push(Promise.resolve(alike));
    this.asBefore.add(index);
    this.beside.add(index);
    return true;
  }

  /** The finished build of the first pictures, if it was about the same object. It is read from storage. */
  async before(input: WorkInput): Promise<Before | undefined> {
    await this.opening;
    const { left } = this;
    if (!left) return undefined; // Without waiting for a picture that is still being read: it may be one that nobody needs.
    await this.stopFilming(input);
    if (this.left !== left || left.ids.length > input.pictures.length) return undefined;
    const used = left.ids.flatMap((id, i) => (id === undefined ? [] : [i]));
    for (const i of used) {
      if (this.features[i] === undefined) await this.recall(i, givenIn(input, i));
      if (!this.asBefore.has(i)) return undefined;
    }
    return { solved: left.solved, used: new Set(used), pictures: left.ids.length };
  }

  /** The cameras are right, for `before` of the next build. `features` has those of the pictures that were looked at. */
  keepCameras({ cameras, focal, width, height, lens, points, refined, features }: SolvedScan & { features: unknown[] }): void {
    const ids = features.map((found, i) => (found ? this.ids[i] : undefined));
    this.keep(async (keeper) => {
      const parts = await Promise.all(this.compared);
      await keeper.savePairs({
        ids,
        matches: new Map([...this.matches].map(([key, numbers]) => [key, Int32Array.from(numbers)])),
        checked: this.checked,
        compared: new Map(parts.flatMap((part) => [...part].flatMap(([name, alike]) => (alike ? [[name, Int32Array.from(alike.flatMap(({ a, b }) => [a, b]))] as const] : [])))),
        solved: { cameras, focal, width, height, lens, points, refined },
      });
    });
  }

  /** When all of it is in storage. */
  async kept(): Promise<void> {
    if (!this.keeper) return;
    const began = performance.now();
    await this.saving;
    this.log(`kept for filming more, after ${((performance.now() - began) / 1000).toFixed(1)}`);
  }

  /** A picture that was taken. Its outline comes later. */
  expect(index: number, waiting: Omit<Given, 'outline'>): void {
    if (!this.given.has(index)) this.waiting.set(index, waiting);
  }

  /** They may come in any order. */
  add(index: number, given: Given): void {
    this.waiting.delete(index);
    this.given.set(index, given);
    if (this.isHurrying && this.rest) this.readRest(this.rest, this.readersLeft);
    this.wake();
    this.goOn();
  }

  /** They come in the order of the pictures, though some may be left out. */
  saw(index: number, sightings: Sightings): void {
    this.sightings[index] = sightings;
    this.goOn();
  }

  private goOn(): void {
    this.working ??= this.takeAll()
      .catch((error) => {
        this.log(`working ahead failed: ${error}`);
        this.filming = false;
        this.relating = Promise.resolve();
        this.closeReader(); // It may be what stopped answering.
        this.close();
      })
      .finally(() => {
        this.working = undefined;
        if (this.filming && this.next() !== undefined) this.goOn(); // Something came in just as it stopped.
      });
  }

  /** One is read while the one before is compared. No more at once, to leave the phone enough for the camera. */
  private async takeAll(): Promise<void> {
    try {
      for (let index: number | undefined; this.filming && (index = this.next()) !== undefined; ) {
        const given = this.given.get(index)!;
        const { picture, outline, solvePixels } = given;
        this.taken.set(index, given);
        if (await this.recall(index, given)) {
          this.taken.delete(index);
          this.sightings[index] = undefined;
          await this.relateNext(index);
          continue;
        }
        this.reader ??= startReader();
        this.reading = index;
        const began = performance.now();
        let answer: FeatureAnswer;
        try {
          answer = await within(ask(this.reader, { kind: 'features', picture, outline, solvePixels, ahead: this.sightings[index] }));
        } catch (error) {
          if (this.filming) throw error;
          this.taken.delete(index);
          return this.log(`the last picture was not read: ${error}`); // `finish` may be long past it.
        }
        this.reading = undefined;
        this.spent.reading += performance.now() - began;
        this.features[index] = 'features' in answer ? answer.features : null;
        this.taken.delete(index);
        this.keepPicture(index, given);
        if ('features' in answer && answer.whole) this.unsaved.set(index, answer.whole);
        this.sightings[index] = undefined; // Now part of the features. `finish` is given them again.
        if (this.features[index]) await this.relateNext(index);
      }
    } finally {
      this.reading = undefined;
      if (this.isHurrying && this.rest) this.readRest(this.rest, SPARE);
      await this.relating;
      if (!this.filming || this.isHurrying) this.closeReader();
    }
  }

  /** Waits for the comparing before, and not for this one. Once filming is over `finish` sees to it, since the solver may be at work by then. */
  private async relateNext(index: number): Promise<void> {
    for (let before; before !== this.relating; ) await (before = this.relating);
    if (!this.filming) return;
    this.relating = this.relate(index);
    this.relating.catch(() => {}); // Heard of when it is waited for.
  }

  /** The same when nobody waits: once filming is over, the readers go on. */
  private relateLater(index: number): void {
    this.relating = this.relating.then(() => (this.filming ? this.relate(index) : undefined)).catch((error) => {
      this.log(`comparing ahead failed: ${error}`);
      this.close();
    });
  }

  /** Compares a picture with those that were read before it. */
  private async relate(index: number): Promise<void> {
    const began = performance.now();
    const read = this.read().filter((other) => other !== index && (!this.rest || this.rest.wanted(other)));
    if (this.asBefore.has(index) && read.every((other) => this.asBefore.has(other))) return;
    // With known cameras Splat.js is not needed, and mend.ts asks for every pair.
    const pairs = read.map((other) => inOrder(index, other)).filter(([a, b]) => (this.left || mayBeAsked(a, b)) && !this.matches.has(keyOf(a, b)));
    await Promise.all([this.compare(index), within(this.match(pairs))]);
    await this.check(pairs.filter(([a, b]) => this.matches.get(keyOf(a, b))!.length / 2 >= FEWEST).map(([a, b]) => this.toCheck(a, b)));
    this.spent.comparing += performance.now() - began;
  }

  /**
   * The next picture that all is known about, or that was left out while filming. Those first that an earlier build
   * left, then those that may be enough, see half.ts. Of the others only the ones around a turn are ever needed, and
   * nobody knows of a turn before it comes. So the newest are read first.
   */
  private next(): number | undefined {
    if (this.isHurrying) return undefined;
    return [...this.given.keys()].filter((i) => this.features[i] === undefined && !this.taken.has(i) && (this.isOver || i < this.sightings.length) && (!this.onlyHalf || inHalf(i)))
      .sort((a, b) => Number(this.isLeft(b)) - Number(this.isLeft(a)) || Number(inHalf(b)) - Number(inHalf(a)) || (inHalf(a) ? a - b : b - a))[0];
  }

  private isLeft(index: number): boolean {
    return this.left?.ids[index] !== undefined;
  }

  private read(): number[] {
    return this.features.flatMap((found, i) => (found ? [i] : []));
  }

  /** With those just before and after it that this was done for already, so that every two are compared once. */
  private compare(index: number): Promise<unknown> {
    this.beside.add(index);
    const pictures = this.features.map((found, i) => (found && this.beside.has(i) && nearInTime(i, index) ? { object: found.object, room: found.room } : null));
    const piece = { kind: 'compare', pictures: Array.from(pictures, (p) => p ?? null), only: index } as const;
    const found = this.help([piece]).then(([all]) => all);
    found.catch(() => {}); // Heard of in `finish`.
    this.compared.push(found);
    return found;
  }

  private help<P extends Piece>(pieces: P[]): ReturnType<typeof Helpers.prototype.all<P>> {
    this.asked++;
    return this.withHelper(async (helper) => {
      try {
        return await helper.all(pieces);
      } finally {
        this.asked--;
      }
    });
  }

  private withHelper<T>(ask: (helper: Helpers) => Promise<T>): Promise<T> {
    const helper = (this.helper ??= new Helpers(2));
    const outcome = this.helping.then(() => ask(helper));
    this.helping = outcome.catch(() => {}); // It takes one call at a time.
    return outcome;
  }

  /**
   * Always by the features as they were read. The solver looks at them more closely, and by those the answer is a little
   * different: then it mattered whether a pair was checked while the person filmed or afterwards.
   */
  private toCheck(a: number, b: number): PairToCheck {
    return pairToCheck(this.features[a]!, this.features[b]!, a, b, this.matches.get(keyOf(a, b))!, PHONE_LENS);
  }

  /** Finds out what those that were not checked yet are worth. */
  private async check(pairs: PairToCheck[]): Promise<void> {
    const outcomes = await this.help(inLots(pairs));
    outcomes.flat().forEach((agreeing, i) => this.checked.set(keyOf(pairs[i].a, pairs[i].b), agreeing));
  }

  private async match(pairs: [number, number][], onProgress?: (done: number, total: number) => void): Promise<void> {
    const matcher = await (this.matcher ??= Matcher.open(ROOM));
    for (const index of new Set(pairs.flat())) {
      if (this.numbers.has(index)) continue;
      const { n, look } = this.features[index]!.room;
      this.numbers.set(index, matcher.add({ n, desc: look }));
    }
    const found = await matcher.match(pairs.map(([a, b]) => [this.numbers.get(a)!, this.numbers.get(b)!]), RATIO, onProgress);
    pairs.forEach(([a, b], i) => this.matches.set(keyOf(a, b), found[i]));
  }

  /**
   * All that solving the pictures so far takes. Null when there is still something to find out about them,
   * or about half of them if that may do, or once `signal` says that nobody waits for it any more.
   */
  async known(hands: boolean[], turns: SolveInput['turns'], pauses?: number[], signal?: AbortSignal): Promise<SolveInput | null> {
    this.onlyHalf = this.mayDoWithHalf(hands.length, turns);
    const stopped = new Promise<void>((resolve) => signal?.addEventListener('abort', () => resolve(), { once: true }));
    while ((this.working || this.spare.size) && !signal?.aborted) await Promise.race([this.working ?? this.readers(), stopped]); // More may have come in just as it stopped.
    const given = hands.map((_, i) => this.given.get(i));
    if (signal?.aborted || !this.filming || this.given.size !== hands.length || !given.every((one, i) => one && (this.features[i] !== undefined || (this.onlyHalf && !inHalf(i))))) {
      this.onlyHalf = false;
      if (this.filming) this.goOn();
      return null;
    }
    const all = given as Given[];
    return { pictures: all.map(({ picture }) => picture), sightings: [], outlines: all.map(({ outline }) => outline), solvePixels: all[0].solvePixels, hands, turns, pauses };
  }

  /** After `finish`, when there are more pictures after all. */
  goOnFilming(): void {
    this.filming = true;
    this.half = undefined;
    this.onlyHalf = false;
    this.cutting = this.cutLater = undefined; // The phone needs its power for the camera.
    this.isOver = false;
    void this.stopReadingOn();
    if (this.working) return;
    this.closeReader();
    this.goOn();
  }

  /**
   * Filming is over, and the last pictures still get their outlines. Until the build asks for the pictures, those that
   * nobody read yet are read, each as soon as it has its outline. Most of that is to find what stands out in the whole
   * picture, which needs no outline and is done while they wait for it.
   */
  hurry(): void {
    this.isOver = true;
    this.cutLater?.();
    if (!this.filming || this.left) return; // The build before may have needed others.
    const { given, waiting } = this;
    const onlyHalf = !this.needsAll && isLong(given.size + waiting.size, this.isTurned);
    this.readRest({ count: Math.max(-1, ...given.keys(), ...waiting.keys()) + 1, given: (i) => given.get(i), sightings: this.sightings, wanted: (i) => !onlyHalf || inHalf(i) }, this.readersLeft);
  }

  /** The one from filming counts while it is busy: more at once would be too much beside the outline model. */
  private get readersLeft(): number {
    return this.reading === undefined ? SPARE : SPARE - 1;
  }

  private get isHurrying(): boolean {
    return this.isOver && this.filming && !this.left;
  }

  private wake(): void {
    for (const goOn of this.idle.splice(0)) goOn();
  }

  /**
   * Reads on while the cameras of half the pictures are looked for. Of the others, the build mostly asks for those
   * around a turn, and in a scan that has just ended the newest are the ones that nobody has read yet. Also when the
   * guide saw no turn: in 5 scans on an iPhone and 67 on a Mac, half was never enough. Only saves
   * time: `finish` reads what is still missing, and gives out nothing that was not asked for.
   */
  readOn(input: WorkInput): void {
    this.readRest(restOf(input, (i) => !inHalf(i)), 1);
  }

  /** Lets up to `count` readers go through the pictures that are wanted and that nobody has read or is reading. */
  private readRest(rest: Rest, count: number): void {
    this.rest = rest;
    while (this.spare.size < count && !this.spareFailed && (this.nextOfRest() ?? this.nextWaiting()) !== undefined) {
      const reader = startReader();
      const one = { reader, done: Promise.resolve() };
      this.spare.add(one);
      one.done = this.readWith(reader).catch((error) => {
        this.spareFailed = true; // `finish` has its own way, with more patience.
        this.log(`reading on failed: ${error}`);
      }).finally(() => {
        reader.terminate();
        this.spare.delete(one);
      });
    }
  }

  private async readWith(reader: Worker): Promise<void> {
    for (;;) {
      const i = this.nextOfRest();
      if (i === undefined) {
        const next = this.nextWaiting();
        if (next !== undefined) await this.lookAhead(reader, next);
        else if (this.isHurrying && this.rest && this.waiting.size) await new Promise<void>((resolve) => { this.idle.push(resolve); });
        else return;
        continue;
      }
      const given = this.rest!.given(i)!;
      const ahead = this.rest!.sightings[i] ?? this.sightings[i];
      this.taken.set(i, given);
      try {
        if (await this.recall(i, given)) continue;
        const began = performance.now();
        const answer = await within(ask(reader, { kind: 'features', picture: given.picture, outline: given.outline, solvePixels: given.solvePixels, ahead }));
        this.log(`read picture ${i} in ${((performance.now() - began) / 1000).toFixed(1)}: ${answer.took}${'problem' in answer ? ` ${answer.problem}` : ''}`);
        if (!('features' in answer)) this.tooHard.add(i); // Then `finish` tries it again.
        else {
          this.features[i] = answer.features;
          this.keepPicture(i, given);
          if (answer.whole) this.unsaved.set(i, answer.whole);
        }
      } finally {
        this.taken.delete(i);
      }
      this.onRead();
      this.onNext();
      if (this.isHurrying && this.features[i]) this.relateLater(i);
    }
  }

  /** Finds what stands out in a whole picture, before it has an outline. */
  private async lookAhead(reader: Worker, index: number): Promise<void> {
    this.ahead.add(index);
    try {
      const answer = await within(ask(reader, { kind: 'whole', ...this.waiting.get(index)! }));
      if (!('whole' in answer) || !answer.whole) return void this.tooHard.add(index);
      this.sightings[index] = answer.whole;
      this.unsaved.set(index, answer.whole);
    } finally {
      this.ahead.delete(index);
    }
  }

  private nextWaiting(): number | undefined {
    if (!this.isHurrying) return undefined;
    return [...this.waiting.keys()].filter((i) => this.rest?.wanted(i) && !this.sightings[i] && !this.ahead.has(i) && !this.tooHard.has(i)).sort((a, b) => a - b)[0];
  }

  /** The ones for half of a scan come first, and of the others the newest. */
  private nextOfRest(): number | undefined {
    const { rest } = this;
    if (!rest) return undefined;
    return Array.from({ length: rest.count }, (_, i) => i)
      .filter((i) => this.features[i] === undefined && !this.taken.has(i) && !this.ahead.has(i) && !this.tooHard.has(i) && rest.wanted(i) && rest.given(i))
      .sort((a, b) => Number(inHalf(b)) - Number(inHalf(a)) || (inHalf(a) ? a - b : b - a))[0];
  }

  /** The pictures they are busy with are still read to the end, which is sooner than reading them again. */
  private async stopReadingOn(): Promise<void> {
    this.rest = undefined;
    this.wake();
    await this.readers();
  }

  /** When all of them have ended. */
  private readers(): Promise<unknown> {
    return Promise.all([...this.spare].map(({ done }) => done));
  }

  /** The pictures that are wanted are read meanwhile, if it is known which. One that is not is read to the end beside whatever comes next, and nobody waits for it. */
  private async stopFilming(input: WorkInput, wanted?: (picture: number) => boolean): Promise<void> {
    this.filming = false;
    if (wanted && this.isAbout(input)) this.readRest(restOf(input, wanted), 1);
    this.wake();
    if (wanted && this.reading !== undefined && !wanted(this.reading) && this.isAbout(input)) return void await this.relating.catch(() => {});
    await this.working;
    await this.relating.catch(() => {});
    if (this.isAbout(input)) return;
    await this.stopReadingOn();
    this.forget();
  }

  /** Does the rest, or only what is `wanted`: then it can be called again for all. Call `end` when the outcome is no longer needed. */
  async finish(input: WorkInput, signal: AbortSignal, onProgress: (share: number) => void, onSightings: (picture: number, found: Sightings) => void, wanted: (picture: number) => boolean = () => true): Promise<Work> {
    await this.stopFilming(input, wanted);
    const { log } = this;
    const count = input.pictures.filter((_, i) => wanted(i)).length;
    const ahead = this.read().filter((i) => !this.asBefore.has(i)).length;
    this.onRead = () => onProgress(input.pictures.filter((_, i) => wanted(i) && this.features[i] !== undefined).length / count);
    this.readRest(restOf(input, wanted), SPARE);
    await Promise.race([this.relateRest(wanted, signal), aborted(signal)]);
    this.onRead = () => {};
    this.tooHard.clear();
    if (this.keeper) for (let i = 0; i < input.pictures.length; i++) if (wanted(i) && this.features[i] === undefined) await this.recall(i, givenIn(input, i));
    const known = this.features.slice();
    const ready = new Set(this.read().filter((i) => this.beside.has(i)));
    if (this.asBefore.size) log(`${this.asBefore.size} pictures are known from the build before`);
    if (ahead) log(`${ahead} of ${input.pictures.length} pictures were read ahead, in ${(this.spent.reading / 1000).toFixed(1)}, and ${this.matches.size} pairs compared, in ${(this.spent.comparing / 1000).toFixed(1)}`);
    const { pictures, sightings, outlines, solvePixels } = input;
    const found = await readFeatures(pictures, sightings, outlines, solvePixels, signal, log, onProgress, onSightings, pictures.map((_, i) => (wanted(i) ? known[i] : null)));
    this.features = pictures.map((_, i) => (wanted(i) ? found[i] : this.features[i]));
    if (this.reading === undefined) this.closeReader();
    this.unsaved.forEach((found, i) => onSightings(i, found));
    const all = this.features;
    const late = all.map((_, i) => i).filter((i) => !ready.has(i) && wanted(i));
    for (const i of late) if (!known[i]) this.keepPicture(i, givenIn(input, i));
    for (const i of late) if (all[i]) this.compare(i);
    // Without an answer, findPositions compares them itself.
    const compared = Promise.all(this.compared).then((parts): Compared => {
      const known = new Map(parts.flatMap((part) => [...part]));
      return (kind, a, b) => known.get(`${kind} ${a} ${b}`);
    }).catch((): Compared => () => undefined);
    return { features: all.map((one, i) => (wanted(i) && one) || null), compared, pairs: this.pairs };
  }

  /** Waits for the spare readers, and compares what they have read meanwhile. In the end every two pictures are asked about, see mend.ts. */
  private async relateRest(wanted: (picture: number) => boolean, signal: AbortSignal): Promise<void> {
    const comparing = async () => {
      for (;;) {
        const reading = [...this.spare].map((one) => one.done);
        const read = this.read().filter(wanted);
        const late = new Set(read.filter((i) => !this.beside.has(i)));
        if (!late.size && !reading.length) return;
        if (!late.size) await Promise.race([...reading, new Promise<void>((resolve) => { this.onNext = resolve; })]);
        else {
          for (const i of late) this.compare(i);
          await within(this.match(read.flatMap((b, k) => read.slice(0, k).flatMap((a): [number, number][] => ((late.has(a) || late.has(b)) && !this.matches.has(keyOf(a, b)) ? [[a, b]] : [])))));
        }
        signal.throwIfAborted();
      }
    };
    this.relating = comparing().catch((error) => { if (!signal.aborted) this.log(`comparing ahead failed: ${error}`); });
    await this.relating;
    await this.readers();
  }

  private readonly pairs: RoomPairs = {
    match: async (pairs, onProgress) => {
      const began = performance.now();
      const missing = pairs.filter(([a, b]) => !this.matches.has(keyOf(a, b)));
      if (missing.length) await this.match(missing, onProgress);
      this.close();
      this.log(`  GPU matching: ${missing.length} of ${pairs.length} pairs in ${((performance.now() - began) / 1000).toFixed(1)}s`);
      return pairs.map(([a, b]) => this.matches.get(keyOf(a, b))!);
    },
    check: async (pairs) => {
      await this.check(pairs.filter(({ a, b }) => !this.checked.has(keyOf(a, b))).map(({ a, b }) => this.toCheck(a, b)));
      return pairs.map(({ a, b }) => this.checked.get(keyOf(a, b))!);
    },
    checkOthers: async (pairs) => {
      const helpers = new Helpers(2); // Those from before may be cutting out the pictures.
      try {
        return (await helpers.all(inLots(pairs))).flat();
      } finally {
        helpers.end();
      }
    },
  };

  /**
   * Cuts the object out of the pictures, for the shape. Only the lens has to be
   * known for that, so it is done beside sorting them by how the object lay. The
   * ones in `positions` come first, as they are needed first. Called again when
   * more is known, it keeps what still holds. Whoever else needs the helpers comes first.
   */
  cutOut({ pictures, outlines, solvePixels }: WorkInput, { focal, width, lens, positions }: { focal: number; width: number; lens: Lens; positions: number[][] }): void {
    const before = this.cutting && inFocus(this.cutting.cut, focal, lens) ? this.cutting : undefined;
    const isKept = (i: number) => !!before && sameOutline(before.outlines[i], outlines[i]) && (before.cut.shots[i] !== undefined || before.busy.has(i));
    const shown = [...new Set([...positions.flat(), ...outlines.keys()])].filter((i) => outlines[i]);
    const kept = shown.filter(isKept).slice(0, MOST_CUT);
    const shots = outlines.map((outline): CutShot | null | undefined => (outline ? undefined : null));
    for (const i of kept) shots[i] = before!.cut.shots[i];
    const cutting: Cutting = {
      cut: { focal, lens, shots },
      outlines,
      left: new Set(shown.filter((i) => !isKept(i)).slice(0, MOST_CUT - kept.length)),
      busy: new Set(kept.filter((i) => shots[i] === undefined)),
      needed: undefined,
      done: Promise.resolve(),
    };
    this.cutting = cutting;
    this.cutLater = undefined;
    const next = (): [Piece, (outcome: unknown) => void] | undefined => {
      const i = cutting.needed ? cutting.needed.find((picture) => cutting.left.has(picture)) : cutting.left.values().next().value;
      if (i === undefined || this.asked || this.cutting !== cutting) return undefined;
      cutting.left.delete(i);
      cutting.busy.add(i);
      return [{ kind: 'shot', order: { image: pictures[i], outline: outlines[i]!, pose: STILL, focal, width, lens, pixels: solvePixels * SHARP } }, (shot) => {
        for (const one of [cutting, this.cutting]) if (one?.busy.delete(i)) one.cut.shots[i] = shot as CutShot | null;
      }];
    };
    const isDone = () => this.cutting !== cutting || !(cutting.needed ?? [...cutting.left]).some((i) => cutting.left.has(i));
    const cutAll = async () => {
      await before?.done;
      while (!isDone()) await this.withHelper((helper) => helper.each(next));
    };
    cutting.done = cutAll().catch((error) => this.log(`cutting out failed: ${error}`));
  }

  /**
   * The same for a lens that is known early, which saves time only when somebody waits for the object. While the person
   * still films, the outline model is open, and cutting out beside the search made the peak higher (`docs/research.md`).
   */
  cutOutOnceOver(...order: Parameters<PictureWork['cutOut']>): void {
    this.cutLater = () => this.cutOut(...order);
    if (this.isOver) this.cutLater();
  }

  /** Whether every second picture may do. Not without the motion sensor, which tells whether the cameras are right. After a pause it may: an object that was moved meanwhile shows in the half too. */
  mayDoWithHalf(count: number, turns: SolveInput['turns']): boolean {
    return !this.needsAll && isLong(count, this.isTurned) && turns.filter(Boolean).length > count / 2;
  }

  /** What was cut out, if it goes with these cameras. Waits only for the pictures in `positions`: the build cuts out the others while it measures those. */
  async cutFor({ focal, width, lens, positions }: { focal: number; width: number; lens: Lens; positions: number[][] }): Promise<CutOut | undefined> {
    const { cutting } = this;
    if (!cutting) return undefined;
    cutting.needed = positions.flat();
    await cutting.done;
    const { cut } = cutting;
    if (!inFocus(cut, focal, lens)) return undefined;
    return cut.focal === focal ? cut : { focal, lens, shots: cut.shots.map((shot) => shot && withFocal(shot, focal, width)) };
  }

  /** Another tap gives other outlines, and a rougher build smaller pictures. */
  isAbout({ pictures, outlines, solvePixels }: WorkInput): boolean {
    const looked = new Set([...Object.keys(this.features).map(Number), ...this.taken.keys()]);
    return [...looked].every((i) => {
      const given = this.taken.get(i) ?? this.given.get(i);
      // Without one, it was read for the build itself.
      return !given || (i < pictures.length && given.solvePixels === solvePixels && sameOutline(given.outline, outlines[i]));
    });
  }

  private forget(): void {
    this.log('what was found ahead is about something else');
    this.half = undefined;
    this.features = [];
    this.matches.clear();
    this.checked.clear();
    this.compared = [];
    this.ids = [];
    this.asBefore.clear();
    this.beside.clear();
    this.close();
  }

  private closeReader(): void {
    this.reader?.terminate();
    this.reader = undefined;
  }

  /** Gives back the graphics chip. */
  private close(): void {
    void this.matcher?.then((matcher) => matcher.close(), () => {});
    this.matcher = undefined;
    this.numbers.clear();
  }

  end(): void {
    this.filming = false;
    this.rest = undefined;
    this.wake();
    this.cutting = this.cutLater = undefined;
    for (const { reader } of this.spare) reader.terminate();
    this.closeReader();
    this.helper?.end();
    this.close();
  }
}

const givenIn = ({ pictures, outlines, solvePixels }: WorkInput, index: number): Given => ({ picture: pictures[index], outline: outlines[index], solvePixels });
const inPairs = (numbers: Int32Array): LookAlike[] => Array.from({ length: numbers.length / 2 }, (_, i) => ({ a: numbers[i * 2], b: numbers[i * 2 + 1] }));

const inLots = (pairs: PairToCheck[]) =>
  Array.from({ length: Math.ceil(pairs.length / LOT) }, (_, i) => ({ kind: 'check', pairs: pairs.slice(i * LOT, (i + 1) * LOT) }) as const);

/** Whether something cut out for one lens does for another. Without a bend to take out, the focal length changes no pixel. */
const inFocus = (cut: CutOut, focal: number, lens: Lens) => cut.lens.k1 === lens.k1 && cut.lens.k2 === lens.k2 && (cut.focal === focal || (!lens.k1 && !lens.k2));

function sameOutline(a: Outline | null, b: Outline | null): boolean {
  if (!a || !b) return a === b;
  return a.width === b.width && a.height === b.height && a.mask.every((value, i) => value === b.mask[i]);
}
