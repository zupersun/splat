// Which spots on the object are lit up over the live camera picture: those that
// were filmed well enough for the build to use. Where none are, something is
// missing. When it is not known where they belong, there are none at all.

import type { Outline } from '../cutout/outliner';
import type { Quaternion } from './motion';
import type { Seen } from './rests';
import { MISFIT, Surface, type LitSpot, type Place } from './surface';

/** Longest side, in pixels, of the outlines that are kept for this. */
const LONGEST = 192;
/** Without a motion sensor, people are taken to look down this many degrees. */
const USUAL_DOWN = 35;

type Small = Pick<Outline, 'mask' | 'width' | 'height'>;
type Filmed = Seen & { isUseful: boolean };

export interface Shown {
  /** Which way the object lies. The dots of another way are others. */
  lay: number;
  spots: LitSpot[];
  /** Between two of them, as a share of the picture's longer side. */
  apart: number;
}

export class Lights {
  private readonly surface = new Surface();
  private readonly outlines = new Map<number, { outline: Small; turn: Quaternion | undefined }>();
  private filmed: Filmed[] = [];
  /** Pictures that still have to be looked at, or again. */
  private waiting: Filmed[] = [];
  /** The last picture, if it shows the object as it lies. */
  private last: Filmed | undefined;
  /** Where the object was in the last outline, and how far it went since. */
  private place: Place | undefined;
  private turnThen: Quaternion | undefined;
  private moved: { dx: number; dy: number } | null = null;
  private size = { width: 1, height: 1 };

  /** The outline of a picture that was kept, and how the phone was held. */
  outlined(picture: number, outline: Outline, turn: Quaternion | undefined): void {
    this.outlines.set(picture, { outline: smaller(outline), turn });
    this.sort(this.filmed);
  }

  /** What is known about all pictures now. That may change for earlier ones too. */
  sort(filmed: Filmed[]): void {
    this.filmed = filmed;
    this.waiting = [...filmed];
    const last = filmed.at(-1);
    this.last = last?.state === 'clear' ? last : undefined;
  }

  /** Does a little of the work, and says whether there is more. Call it once for every picture on the screen, so that none is late. */
  catchUp(): boolean {
    for (;;) {
      const one = this.waiting.shift();
      if (!one) return false;
      const { picture, side, heading, lay, state, isUseful } = one;
      const known = this.outlines.get(picture);
      if (!known) continue;
      if (state !== 'clear') {
        if (this.surface.forget(picture)) return this.waiting.length > 0;
        continue;
      }
      const isWork = this.surface.show({ picture, turn: known.turn ?? standIn(one), offset: side - heading, lay, isUseful, outline: known.outline });
      if (isWork) return this.waiting.length > 0;
    }
  }

  /** Where the object is on the screen, from the newest outline. */
  found(outline: Outline, turn: Quaternion | undefined): void {
    const { last } = this;
    this.moved = { dx: 0, dy: 0 };
    this.size = outline;
    this.turnThen = turn;
    this.place = last && this.surface.locate(last.lay, turn ?? standIn(last), last.side - last.heading, smaller(outline));
  }

  /** How far it went since then, in shares of the picture's width, or that it is out of sight. */
  drifted(moved: { dx: number; dy: number } | null): void {
    this.moved = moved;
  }

  /** The lit spots as the phone sees them now. Null when nobody knows where they are. */
  now(turn: Quaternion | undefined): Shown | null {
    const { last, place, moved, size: { width, height } } = this;
    if (!last || !place || !moved || place.off > MISFIT) return null;
    const offset = last.side - last.heading;
    const turnNow = turn ?? standIn(last);
    // It was looked for by what could be seen of it. That also goes across the picture when the phone goes around it, though the middle stays.
    const passed = !this.turnThen ? { dx: 0, dy: 0 } : this.surface.passing(last.lay, this.turnThen, turnNow, offset, place, width, height);
    const at = { x: place.x + moved.dx - passed.dx, y: place.y + (moved.dy * width) / height - passed.dy };
    const view = this.surface.view(last.lay, turnNow, offset, at, width, height, place.far);
    return view ? { lay: last.lay, spots: view.spots, apart: view.apart } : null;
  }
}

/** How a phone is held that points this way, upright. */
function standIn({ heading, down }: Pick<Seen, 'heading' | 'down'>): Quaternion {
  const [yaw, pitch] = [(-heading * Math.PI) / 360, ((90 - (down || USUAL_DOWN)) * Math.PI) / 360];
  return [Math.sin(pitch) * Math.cos(yaw), Math.sin(pitch) * Math.sin(yaw), Math.cos(pitch) * Math.sin(yaw), Math.cos(pitch) * Math.cos(yaw)];
}

function smaller({ mask, width, height }: Small): Small {
  const step = Math.max(1, Math.max(width, height) / LONGEST);
  if (!mask || step === 1) return { mask, width, height };
  const [w, h] = [Math.round(width / step), Math.round(height / step)];
  const small = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) small[y * w + x] = mask[Math.floor(((y + 0.5) * height) / h) * width + Math.floor(((x + 0.5) * width) / w)];
  }
  return { mask: small, width: w, height: h };
}
