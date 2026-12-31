// Follows an object that is nothing but thin parts, such as the frame of glasses.
// In a view with room to spare those are a few pixels wide, and the model loses
// them. So it looks twice at every picture: to see where the object went, and then
// close up. Thin things are also easily lost for good: once a part is missing, or
// the table was taken along, the model goes on from that. So only an outline that it
// is sure of is something to go on from, and with any doubt it is shown the
// picture that the person tapped again.

import { grown, shown, type Prompt } from './findObject';
import type { Earlier, Eyes, Seen, Start } from './followObject';
import { areaOf, boxAround } from './masks';
import { boxIn, cutFrom, cutOff, longSide, regionOf, viewAround, type PictureSize, type Region, type View } from './views';

/** The view to look for it in, as many times the size of the object. The wider one is for when it is not there, and the widest, all of the picture, for when it was not in the last one either. */
const NEAR = 1.8;
const FAR = 3;
const ANYWHERE = Infinity;
/** For the outline itself. In a view twice the size of the object, the table inside the frame was taken along. */
const ROOM = 1.3;
/** Added on every side of a box to ask with, in its own sizes. */
const MARGIN = 0.04;
/** Views smaller than this share of the picture's short side only blow up blur. */
const MIN_VIEW = 0.5;
/** Sure enough of where it went. Thin things never get as sure as others. */
const SEEN = 0.3;
/** Below this it is no outline. */
const LEAST = 0.6;
/** From this on it is something to go on from. An answer of 0.63, with a piece of table, spoilt all pictures after it. */
const SURE = 0.8;
/** Less than this of what it was lately is worth another question. */
const SMALLER = 0.75;
/** What it was lately counts this much less with every picture. */
const FADES = 0.92;
/** What doubling the area is worth in confidence, up to this much more than it was lately. */
const SIZE_BONUS = 0.1;
const ENOUGH = 1.3;
/** From one picture to the next it may change this much in area and in length, which grows fast when an arm that was cut off comes into the picture. With the table inside the frame the area is ten times as much. */
const MORE = 1.8;
const LESS = 0.4;
const LONGER = 1.8;
const SHORTER = 0.5;
/** That much more for every picture without it. */
const LOOSER = 0.15;
/** After this many looks it starts again from the last good picture, so that a question in between never takes long to make up for. */
const REMEMBERS = 16;

interface Answer {
  seen: Seen;
  region: Region;
  area: number;
}

export class ThinFollower {
  readonly thin = true;
  private last: Region;
  /** How long it was when all of it was seen. A view for less would cut it off. */
  private length: number;
  /** About how large it should be, from the last pictures. 0 when that is not known. */
  private usual = 0;
  /** The last picture with an outline to go on from. */
  private good: Start;
  /** What the model has in mind: a picture with a prompt, and what it was shown since. */
  private memory: { from: Start; looks: { index: number; view: View }[] };
  private forgot = false;
  /** For how many pictures it has been out of sight. In that time it can change more. */
  private lost = 0;

  constructor(
    private readonly eyes: Eyes,
    private readonly picture: PictureSize,
    private readonly start: Start,
  ) {
    this.last = regionOf(start.prompt.box, start.view);
    this.length = longSide(this.last);
    this.good = start;
    this.memory = { from: start, looks: [] };
  }

  async begin(): Promise<Seen> {
    const first = await this.eyes.start(this.start.picture, this.start.view, this.start.prompt);
    const answer = answerOf(first);
    this.last = answer?.region ?? this.last;
    this.usual = answer?.area ?? 0;
    this.length = longSide(this.last);
    return first;
  }

  resume(earlier: Earlier[], lost: number): void {
    const { picture } = this;
    for (const { index, mask, width, confidence } of earlier) {
      const see = (view: View): Seen => ({ mask: cutFrom(mask, width, view, picture), view, confidence, visible: true });
      const rough = answerOf(see(viewAround(this.last, Math.max(picture.width, picture.height), picture)));
      if (!rough) continue;
      // Saved outlines are thicker, so they say nothing about the area.
      this.last = answerOf(see(this.around(rough.region, ROOM)))?.region ?? this.last;
      if (confidence < SURE) continue;
      this.length = longSide(this.last);
      this.good = this.goodAt(index);
    }
    this.lost = lost;
    this.goOnFrom(this.good);
  }

  interrupt(): void {
    this.forgot = true;
  }

  get needs(): number[] {
    const { from, looks } = this.memory;
    return [...new Set([this.start.picture, this.good.picture, from.picture, ...looks.map(({ index }) => index)])];
  }

  async next(index: number): Promise<Seen | null> {
    if (this.memory.looks.length >= REMEMBERS) this.goOnFrom(this.good);
    const answers = await this.lookFor(index);
    const sure = this.isFine(this.best(answers));
    if (!sure) {
      this.goOnFrom(this.start);
      answers.push(...(await this.lookFor(index)));
    }
    const best = this.best(answers);
    if (best) {
      const fine = this.isFine(best);
      this.last = best.region;
      // After a while out of sight, what it was before says little.
      this.usual = Math.max(best.area, this.usual * FADES ** (1 + this.lost));
      this.lost = 0;
      if (fine) {
        this.length = longSide(best.region);
        this.good = this.goodAt(index);
      }
    } else {
      this.lost++;
    }
    if (!sure) this.goOnFrom(this.good);
    return best?.seen ?? null;
  }

  /** All answers that may be the object, with what the model has in mind now. */
  private async lookFor(index: number): Promise<Answer[]> {
    const answers: Answer[] = [];
    for (const room of [NEAR, this.lost ? ANYWHERE : FAR]) {
      const rough = await this.follow(index, this.around(this.last, room, this.length));
      const there = rough.confidence >= SEEN ? answerOf(rough) : null;
      if (!there) continue;
      const close = await this.follow(index, this.around(there.region, ROOM));
      answers.push(...[rough, close].filter((seen) => !cutOff(seen.mask, seen.view, this.picture)).flatMap((seen) => this.likely(seen)));
      if (!this.isFine(this.best(answers))) answers.push(...this.likely(await this.ask(index, there.region)));
      if (answers.length) break;
    }
    return answers;
  }

  private async follow(index: number, view: View): Promise<Seen> {
    const { from, looks } = this.memory;
    if (this.forgot) {
      await this.eyes.start(from.picture, from.view, from.prompt);
      for (const look of looks) await this.eyes.follow(look.index, look.view);
      this.forgot = false;
    }
    looks.push({ index, view });
    return this.eyes.follow(index, view);
  }

  /** Afresh, with only the box. */
  private ask(index: number, region: Region): Promise<Seen> {
    this.forgot = true;
    const view = this.around(region, ROOM * (1 + MARGIN));
    return this.eyes.start(index, view, { points: [], box: grown(boxIn(region, view), MARGIN) });
  }

  private goOnFrom(from: Start): void {
    this.memory = { from, looks: [] };
    this.forgot = true;
  }

  private goodAt(picture: number): Start {
    const view = this.around(this.last, ROOM);
    const prompt: Prompt = { points: [], box: boxIn(this.last, view) };
    return { picture, view, prompt };
  }

  private around(region: Region, room: number, least = 0): View {
    const { width, height } = this.picture;
    return viewAround(region, Math.max(Math.min(width, height) * MIN_VIEW, Math.max(longSide(region), least) * room), this.picture);
  }

  private best(answers: Answer[]): Answer | null {
    const worth = ({ seen, area }: Answer) => seen.confidence + (this.usual ? SIZE_BONUS * Math.log2(Math.min(area / this.usual, ENOUGH)) : 0);
    return answers.reduce<Answer | null>((best, one) => (best && worth(best) >= worth(one) ? best : one), null);
  }

  private isFine(answer: Answer | null): boolean {
    return answer !== null && answer.seen.confidence >= SURE && answer.area >= SMALLER * this.usual;
  }

  private likely(seen: Seen): Answer[] {
    const answer = seen.confidence >= LEAST ? answerOf(seen) : null;
    if (!answer) return [];
    const [more, longer] = [this.usual ? answer.area / this.usual : 1, longSide(answer.region) / this.length];
    const slack = 1 + LOOSER * Math.min(this.lost, 5);
    return more < MORE * slack && more > LESS / slack && longer < LONGER * slack && longer > SHORTER / slack ? [answer] : [];
  }
}

function answerOf(seen: Seen): Answer | null {
  const clean = shown(seen.mask, 'all');
  const box = seen.visible ? boxAround(clean) : null;
  return box && { seen, region: regionOf(box, seen.view), area: areaOf(clean) * seen.view.size ** 2 };
}
