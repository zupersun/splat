// What can be found out about the pictures of a scan before all of them are
// there: what stands out in each, and what looks alike in any two. It begins
// while the person films. When it is done makes no difference to the outcome,
// and whatever is missing in the end is done then.

import { ask, PHONE_LENS, readFeatures, startReader, type RoomPairs } from './cameras';
import type { PictureFeatures, Sightings } from './features';
import type { Piece } from './crew';
import { Helpers } from './helpers';
import { Matcher } from './match';
import { FEWEST, pairToCheck, type PairToCheck } from './pairCheck';
import { within } from './patience';
import { nearInTime, type Compared } from './positions';
import type { CutOut, Lens, Outline } from './shot';
import type { SolveInput } from './fromScan';
import { STILL } from './vec';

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
const [ALL_OF, WINDOW] = [30, 20];
const mayBeAsked = (a: number, b: number) => b < ALL_OF || b - a <= WINDOW || (b - a) % 2 === 0;
/** How much more alike a match must look than the next best one. Splat.js asks for this. */
const RATIO = 0.8;

/** Pairs that a helper checks in one go. */
const LOT = 24;

/** They stay in memory next to the pictures that are compared, at up to 1 MB each. */
const MOST_CUT = 60;

const keyOf = (a: number, b: number) => a * 1000 + b;

export class PictureWork {
  /** By number of the picture. */
  private readonly given = new Map<number, Given>();
  private readonly sightings: (Sightings | undefined)[] = [];
  private features: (PictureFeatures | null | undefined)[] = [];
  private matches = new Map<number, number[]>();
  /** For pairs with enough matches, which of them one motion of the camera explains. */
  private checked = new Map<number, Int32Array | null>();
  private compared: Promise<Map<string, ReturnType<Compared>>>[] = [];
  private working: Promise<void> | undefined;
  private reader: Worker | undefined;
  private helper: Helpers | undefined;
  private helping: Promise<unknown> = Promise.resolve();
  /** What was found in pictures that came without sightings. */
  private readonly unsaved = new Map<number, Sightings>();
  private matcher: Promise<Matcher> | undefined;
  /** The number the matcher knows a picture by. */
  private numbers = new Map<number, number>();
  private filming = true;
  private cutting: Promise<CutOut | undefined> | undefined;

  constructor(private readonly log: (line: string) => void) {}

  /** They may come in any order. */
  add(index: number, given: Given): void {
    this.given.set(index, given);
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
        this.reader?.terminate(); // It may be what stopped answering.
        this.close();
      })
      .finally(() => {
        this.working = undefined;
        if (this.filming && this.next() !== undefined) this.goOn(); // Something came in just as it stopped.
      });
  }

  /** One after the other, to leave the phone enough for the camera. */
  private async takeAll(): Promise<void> {
    for (let index: number | undefined; this.filming && (index = this.next()) !== undefined; ) {
      const { picture, outline, solvePixels } = this.given.get(index)!;
      this.reader ??= startReader();
      const answer = await within(ask(this.reader, { kind: 'features', picture, outline, solvePixels, ahead: this.sightings[index] }));
      this.features[index] = 'features' in answer ? answer.features : null;
      if ('features' in answer && answer.whole) this.unsaved.set(index, answer.whole);
      this.sightings[index] = undefined; // Now part of the features. `finish` is given them again.
      if (!this.features[index]) continue;
      const others = this.read().filter((other) => other !== index && mayBeAsked(Math.min(index, other), Math.max(index, other)));
      const pairs = others.map((other): [number, number] => (other < index ? [other, index] : [index, other]));
      await Promise.all([this.compare(index), within(this.match(pairs))]);
      await this.check(pairs.flatMap(([a, b]) => {
        const matches = this.matches.get(keyOf(a, b))!;
        return matches.length / 2 < FEWEST ? [] : [pairToCheck(this.features[a]!, this.features[b]!, a, b, matches, PHONE_LENS)];
      }));
    }
  }

  /** The first picture that all is known about, or that was left out while filming. */
  private next(): number | undefined {
    return [...this.given.keys()].filter((i) => this.features[i] === undefined && i < this.sightings.length).sort((a, b) => a - b)[0];
  }

  private read(): number[] {
    return this.features.flatMap((found, i) => (found ? [i] : []));
  }

  /** With those just before and after it that were read already. */
  private compare(index: number): Promise<unknown> {
    const pictures = this.features.map((found, i) => (found && nearInTime(i, index) ? { object: found.object, room: found.room } : null));
    const piece = { kind: 'compare', pictures: Array.from(pictures, (p) => p ?? null), only: index } as const;
    const found = this.help([piece]).then(([all]) => all);
    found.catch(() => {}); // Heard of in `finish`.
    this.compared.push(found);
    return found;
  }

  private help<P extends Piece>(pieces: P[]): ReturnType<typeof Helpers.prototype.all<P>> {
    const helper = (this.helper ??= new Helpers(2));
    const outcome = this.helping.then(() => helper.all(pieces));
    this.helping = outcome.catch(() => {}); // It takes one call at a time.
    return outcome;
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

  /** All that solving the pictures so far takes. Null when there is still something to find out about them. */
  async known(hands: boolean[], turns: SolveInput['turns'], pauses?: number[]): Promise<SolveInput | null> {
    while (this.working) await this.working; // More may have come in just as it stopped.
    const given = hands.map((_, i) => this.given.get(i));
    if (!this.filming || this.given.size !== hands.length || !given.every((one, i) => one && this.features[i] !== undefined)) return null;
    const all = given as Given[];
    return { pictures: all.map(({ picture }) => picture), sightings: [], outlines: all.map(({ outline }) => outline), solvePixels: all[0].solvePixels, hands, turns, pauses };
  }

  /** After `finish`, when there are more pictures after all. */
  goOnFilming(): void {
    this.filming = true;
    this.reader = undefined;
    this.goOn();
  }

  /** Does the rest. Call `end` when the outcome is no longer needed. */
  async finish(input: WorkInput, signal: AbortSignal, onProgress: (share: number) => void, onSightings: (picture: number, found: Sightings) => void): Promise<Work> {
    this.filming = false;
    await this.working;
    if (!this.isAbout(input)) this.forget();
    const ready = new Set(this.read());
    const { log } = this;
    if (ready.size) log(`${ready.size} of ${input.pictures.length} pictures were read ahead, and ${this.matches.size} pairs compared`);
    const { pictures, sightings, outlines, solvePixels } = input;
    this.features = await readFeatures(pictures, sightings, outlines, solvePixels, signal, log, onProgress, onSightings, this.features);
    this.reader?.terminate();
    this.unsaved.forEach((found, i) => onSightings(i, found));
    const features = Array.from(this.features, (found) => found ?? null);
    const [all, late] = [this.features, features.map((_, i) => i).filter((i) => !ready.has(i))];
    // Each with those before it, so that every two are compared once.
    this.features = all.map((found, i) => (ready.has(i) ? found : undefined));
    for (const i of late) {
      this.features[i] = all[i];
      if (all[i]) this.compare(i);
    }
    this.features = features;
    // Without an answer, findPositions compares them itself.
    const compared = Promise.all(this.compared).then((parts): Compared => {
      const known = new Map(parts.flatMap((part) => [...part]));
      return (kind, a, b) => known.get(`${kind} ${a} ${b}`);
    }).catch((): Compared => () => undefined);
    return { features, compared, pairs: this.pairs };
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
      await this.check(pairs.filter(({ a, b }) => !this.checked.has(keyOf(a, b))));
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
   * Cuts the object out of all pictures, for the shape. Only the lens has to be
   * known for that, so it is done beside sorting them by how the object lay.
   */
  cutOut({ pictures, outlines }: WorkInput, { focal, width, lens }: { focal: number; width: number; lens: Lens }): void {
    if (pictures.length > MOST_CUT) return;
    const shown = outlines.flatMap((outline, i) => (outline ? [{ kind: 'shot', order: { image: pictures[i], outline, pose: STILL, focal, width, lens } } as const] : []));
    this.cutting = this.help(shown).then((cut) => ({ focal, lens, shots: outlines.map((outline) => (outline ? cut.shift()! : null)) }), () => undefined);
  }

  /** What was cut out, if it goes with these cameras. */
  async cutFor({ focal, lens }: { focal: number; lens: Lens }): Promise<CutOut | undefined> {
    const cut = await this.cutting;
    return cut && cut.focal === focal && cut.lens.k1 === lens.k1 && cut.lens.k2 === lens.k2 ? cut : undefined;
  }

  /** Another tap gives other outlines, and a rougher build smaller pictures. */
  isAbout({ pictures, outlines, solvePixels }: WorkInput): boolean {
    return this.features.every((_, i) => {
      const { outline, solvePixels: pixels } = this.given.get(i)!;
      return i < pictures.length && pixels === solvePixels && sameOutline(outline, outlines[i]);
    });
  }

  private forget(): void {
    this.log('what was found ahead is about something else');
    this.features = [];
    this.matches.clear();
    this.checked.clear();
    this.compared = [];
    this.close();
  }

  /** Gives back the graphics chip. */
  private close(): void {
    void this.matcher?.then((matcher) => matcher.close(), () => {});
    this.matcher = undefined;
    this.numbers.clear();
  }

  end(): void {
    this.filming = false;
    this.reader?.terminate();
    this.helper?.end();
    this.close();
  }
}

const inLots = (pairs: PairToCheck[]) =>
  Array.from({ length: Math.ceil(pairs.length / LOT) }, (_, i) => ({ kind: 'check', pairs: pairs.slice(i * LOT, (i + 1) * LOT) }) as const);

function sameOutline(a: Outline | null, b: Outline | null): boolean {
  if (!a || !b) return a === b;
  return a.width === b.width && a.height === b.height && a.mask.every((value, i) => value === b.mask[i]);
}
