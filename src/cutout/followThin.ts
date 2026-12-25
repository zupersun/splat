// Follows an object that is nothing but thin parts, such as the frame of glasses.
// From one picture to the next the model loses those within a few pictures. When
// it is given the box around the object it outlines them well, as long as the
// view is hardly larger than the object. So here it only has to say roughly where
// the object went, and is then asked afresh in every picture.

import { grown, type Prompt } from './findObject';
import type { Earlier, Eyes, Seen, Start } from './followObject';
import { areaOf, boxAround, GRID, tidy } from './masks';
import { boxIn, cutFrom, longSide, regionOf, viewAround, type PictureSize, type Region, type View } from './views';

/** Views to look for it in, as many times the size of the object. The wider ones are for when it jumped. */
const ROOMS = [1.35, 1.8, 2.6];
/** For the outline itself. In a view twice the size of the object, the table inside the frame was taken along. */
const ROOM = 1.3;
/** Added on every side of the box, in its own sizes. The larger one is for when the outline is smaller than it was, because a part that is lost once would stay lost. */
const MARGINS = [0.04, 0.15];
/** Less than this of what it was lately is worth another question. */
const SMALLER = 0.75;
/** What it was lately counts this much less with every picture. */
const FADES = 0.92;
/** Views smaller than this share of the picture's short side only blow up blur. */
const MIN_VIEW = 0.5;
/** Sure enough of where it went. Thin things never get as sure as others. */
const SEEN = 0.3;
/** Sure enough of the outline. */
const SURE = 0.6;
/** From one picture to the next it may change this much in area and in length. When the table is taken along it is more. */
const [MORE, LESS] = [1.6, 0.5];
const [LONGER, SHORTER] = [1.4, 0.6];
/** That much more for every picture without it. */
const LOOSER = 0.15;

interface Size {
  region: Region;
  area: number;
}

export class ThinFollower {
  readonly thin = true;
  private last: Size;
  /** About how large it should be, from the last pictures. 0 when that is not known. */
  private usual = 0;
  /** The last picture with an outline. It is all that the model has in mind. */
  private good: Start;
  private forgot = false;
  /** For how many pictures it has been out of sight. In that time it can change more. */
  private lost = 0;

  constructor(
    private readonly eyes: Eyes,
    private readonly picture: PictureSize,
    private readonly start: Start,
  ) {
    this.last = { region: regionOf(start.prompt.box, start.view), area: 0 };
    this.good = start;
  }

  async begin(): Promise<Seen> {
    const first = await this.eyes.start(this.start.picture, this.start.view, this.start.prompt);
    this.last = sizeOf(first) ?? this.last;
    this.usual = this.last.area;
    return first;
  }

  resume(earlier: Earlier[], lost: number): void {
    const { picture } = this;
    for (const { index, mask, width, confidence } of earlier) {
      const see = (view: View): Seen => ({ mask: cutFrom(mask, width, view, picture), view, confidence, visible: true });
      const rough = sizeOf(see(viewAround(this.last.region, Math.max(picture.width, picture.height), picture)));
      if (!rough) continue;
      const seen = see(this.around(rough.region, ROOM));
      // Saved outlines are thicker, so they say nothing about the area.
      this.last = sizeOf(seen) ?? this.last;
      this.good = { picture: index, view: seen.view, prompt: { points: [], box: boxIn(this.last.region, seen.view) } };
    }
    this.lost = lost;
    this.interrupt();
  }

  interrupt(): void {
    this.forgot = true;
  }

  get needs(): number[] {
    return [this.start.picture, this.good.picture];
  }

  async next(index: number): Promise<Seen | null> {
    for (const room of ROOMS) {
      if (this.forgot) await this.eyes.start(this.good.picture, this.good.view, this.good.prompt);
      this.forgot = false;
      const rough = await this.eyes.follow(index, this.around(this.last.region, room));
      const there = rough.confidence >= SEEN && sizeOf(rough);
      if (there) {
        const best = await this.outline(index, there.region);
        if (best) {
          this.last = best.size;
          // After a while out of sight, what it was before says little.
          this.usual = Math.max(best.size.area, this.usual * FADES ** (1 + this.lost));
          this.lost = 0;
          this.good = { picture: index, view: best.seen.view, prompt: best.prompt };
          return best.seen;
        }
      }
      // It has looked at something else now.
      this.forgot = true;
    }
    this.lost++;
    return null;
  }

  private async outline(index: number, region: Region): Promise<{ seen: Seen; prompt: Prompt; size: Size } | null> {
    let best: { seen: Seen; prompt: Prompt; size: Size } | null = null;
    for (const margin of MARGINS) {
      const view = this.around(region, ROOM * (1 + margin));
      const prompt = { points: [], box: grown(boxIn(region, view), margin) };
      const seen = await this.eyes.start(index, view, prompt);
      const size = sizeOf(seen);
      const better = size && seen.confidence >= SURE && this.isLikely(size) && (!best || size.area > best.size.area);
      if (better) best = { seen, prompt, size };
      this.forgot = !better;
      if (best && best.size.area >= SMALLER * this.usual) break;
    }
    return best;
  }

  private around(region: Region, room: number): View {
    const { width, height } = this.picture;
    return viewAround(region, Math.max(Math.min(width, height) * MIN_VIEW, longSide(region) * room), this.picture);
  }

  private isLikely({ region, area }: Size): boolean {
    const [more, longer] = [this.usual ? area / this.usual : 1, longSide(region) / longSide(this.last.region)];
    const slack = 1 + LOOSER * Math.min(this.lost, 5);
    return more < MORE * slack && more > LESS / slack && longer < LONGER * slack && longer > SHORTER / slack;
  }
}

function sizeOf({ mask, view }: Seen): Size | null {
  const clean = tidy(mask, GRID);
  const box = boxAround(clean);
  return box && { region: regionOf(box, view), area: areaOf(clean) * view.size ** 2 };
}
