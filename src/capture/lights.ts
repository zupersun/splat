// Which spots on the object are lit up over the live camera picture: those that
// were filmed well enough for the build to use. Where none are, something is
// missing. When it is not known where they belong, there are none at all.

import { INSIDE } from '../cutout/masks';
import type { Outline } from '../cutout/outliner';
import { transpose, turn as turnBy, type Vec3 } from '../shape/vec';
import { LENS, type Quaternion } from './motion';
import { follow, goneBy, greyOf, type Grey, type Pin } from './pins';
import type { Seen } from './rests';
import type { Small as Picture } from './spot';
import { cameraOf, MISFIT, Surface, type LitSpot, type Place } from './surface';

/** Longest side, in pixels, of the outlines that are kept for this. */
const LONGEST = 192;
/** Without a motion sensor, people are taken to look down this many degrees. */
const USUAL_DOWN = 35;
/** An outline is off by a little, and by something else every time. So the place gives way by this share. */
const GIVES_WAY = 0.5;
/** When an outline is further from where the object was thought to be, in shares of the picture's longer side, something else was followed. */
const ELSEWHERE = 0.08;
/** Milliseconds in which a dot comes back to where the shape has it, when there is nothing to see around it, and when there is. */
const LOOSE = 3000;
const HELD = 60000;
/** Dots go on for at most this many milliseconds without a new look at the camera. */
const MOST_AHEAD = 100;
/** Once lost, they are out for so many milliseconds, so that nobody sees them jump to where they come on again. */
const OUT = 200;
/** When following them took more milliseconds than this so many times in a row, the phone is slow and stays so. Then they are placed by outline and colours alone. */
const SLOW = 12;
const TIMES = 3;

type Small = Pick<Outline, 'mask' | 'width' | 'height'>;
type Filmed = Seen & { isUseful: boolean };
type At = Omit<Place, 'off'>;

/** One look at the camera's picture. */
export interface Glance {
  picture: Picture;
  turn: Quaternion | undefined;
  time: number;
}

export interface Shown {
  /** Which way the object lies. The dots of another way are others. */
  lay: number;
  spots: LitSpot[];
  /** Between two of them, as a share of the picture's longer side. */
  apart: number;
}

/** How fast it goes, in pixels in a millisecond, now and at the look before, and whether an outline had it on the object. */
interface Dot extends Pin {
  isLit: boolean;
  before: { dx: number; dy: number };
  dx: number;
  dy: number;
  isOn: boolean;
}

/** What was known at the last look. */
interface Track extends Glance {
  grey: Grey;
  lay: number;
  at: At;
  /** How much of that is from outlines that came since it began. */
  righted: At;
  /** How fast the object goes across the picture, besides what turning the phone does to it. */
  drift: { x: number; y: number };
  /** All dots that can be seen. */
  pins: Map<number, Dot>;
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
  /** Where the object was in the last outline, and how far it went since by its colours. */
  private place: Place | undefined;
  private turnThen: Quaternion | undefined;
  private moved: { dx: number; dy: number } | null = null;
  private size = { width: 1, height: 1 };
  private track: Track | undefined;
  /** Dots that the last outline has on the object where the shape has them. Others wait for the next one. */
  private sure = new Set<number>();
  private lostAt = -Infinity;
  /** So many looks in a row took too long. */
  private slow = 0;
  /** Where the object was in earlier looks, without what outlines have righted since. An outline comes long after its picture. */
  private past = new WeakMap<Picture, { at: At; pins: Map<number, Dot> }>();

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

  /** Where the object is, from the newest outline. `picture` is the one that was outlined. */
  found(outline: Outline, turn: Quaternion | undefined, picture?: Picture): void {
    const { last, track } = this;
    this.moved = { dx: 0, dy: 0 };
    this.size = outline;
    this.turnThen = turn;
    this.place = last && this.surface.locate(last.lay, turn ?? standIn(last), last.side - last.heading, smaller(outline));
    if (last && this.place) this.sure = this.surely(outline, turn ?? standIn(last), last, this.place);
    const then = picture && this.past.get(picture);
    if (!track || !this.place || !then || track.lay !== last?.lay || this.place.off > MISFIT) return;
    const { righted } = track;
    const [x, y, far] = [this.place.x - then.at.x - righted.x, this.place.y - then.at.y - righted.y, this.place.far / then.at.far / righted.far];
    const longer = Math.max(outline.width, outline.height);
    if (Math.hypot((x * outline.width) / longer, (y * outline.height) / longer) > ELSEWHERE) {
      this.track = undefined;
      this.lostAt = track.time;
      return;
    }
    const step = { x: GIVES_WAY * x, y: GIVES_WAY * y, far: far ** GIVES_WAY };
    // The dots stay. Only where they should be is another place now.
    track.at = plus(track.at, step);
    track.righted = plus(righted, step);
    // One that was beside the object begins anew where the shape has it.
    for (const [id, pin] of track.pins) {
      const was = then.pins.get(id);
      if (was && isIn(outline, was.x / track.picture.width, was.y / track.picture.height)) pin.isOn = true;
      else if (was || !this.sure.has(id)) track.pins.delete(id);
    }
  }

  private surely(outline: Outline, turn: Quaternion, { lay, side, heading }: Filmed, place: Place): Set<number> {
    const { width, height } = outline;
    return new Set(this.surface.places(lay, turn, side - heading, place, width, height).filter(({ x, y }) => isIn(outline, x, y)).map(({ id }) => id));
  }

  /** How far it went since then by its colours, in shares of the picture's width, or that these are not to be found. `glance` is where that was seen. */
  drifted(moved: { dx: number; dy: number } | null, glance?: Glance): void {
    const before = this.moved;
    this.moved = moved;
    if (!glance || this.slow >= TIMES) this.track = undefined;
    else if (this.track?.picture !== glance.picture) {
      const start = performance.now();
      const next = this.follow(glance, before);
      this.slow = performance.now() - start > SLOW ? this.slow + 1 : 0;
      if (this.track && (!next || this.slow >= TIMES)) this.lostAt = glance.time;
      this.track = next ?? this.begin(glance);
    }
  }

  /** Takes every dot along with what is around it. Undefined when they are not to be found. */
  private follow(glance: Glance, before: Lights['moved']): Track | undefined {
    const { last, track, moved, surface } = this;
    if (!last || track?.lay !== last.lay) return undefined;
    const { width, height } = glance.picture;
    const { lay } = last;
    const offset = last.side - last.heading;
    const passed = Math.max(1, glance.time - track.time);
    const placesAt = (turn: Quaternion | undefined, at: At) => new Map(surface.places(lay, turn ?? standIn(last), offset, at, width, height).map((dot) => [dot.id, { ...dot, x: dot.x * width, y: dot.y * height }]));
    const was = placesAt(track.turn, track.at);
    // The phone's own turning takes everything across the picture. Besides that it goes on as before, or as its colours say.
    const swung = swing(track.at, track.turn, glance.turn, width, height);
    const ways: At[] = [{ ...swung, x: swung.x + track.drift.x * passed, y: swung.y + track.drift.y * passed }];
    if (moved && before) ways.push({ ...track.at, x: track.at.x + moved.dx - before.dx, y: track.at.y + ((moved.dy - before.dy) * width) / height });
    const guesses = ways.map((at) => new Map([...placesAt(glance.turn, at)].flatMap(([id, to]) => {
      const [pin, from] = [track.pins.get(id), was.get(id)];
      return pin && from ? [[id, { ...to, x: pin.x + to.x - from.x, y: pin.y + to.y - from.y }] as const] : [];
    })));
    const grey = greyOf(glance.picture);
    const found = follow(track.grey, grey, track.pins, guesses);
    if (!found) return undefined;
    const guess = ways[found.guess];
    const middle = goneBy(found.way, { x: guess.x * width, y: guess.y * height });
    const at = { x: middle.x / width, y: middle.y / height, far: guess.far / (1 + found.way.larger) };
    const pins: Track['pins'] = new Map();
    for (const [id, { x, y, facing, isLit }] of placesAt(glance.turn, at)) {
      const old = track.pins.get(id);
      const pin = found.pins.get(id);
      if (!pin || !old) {
        // Those that just came into view, or were beside the object, have to be seen on it first.
        pins.set(id, { x, y, facing, isLit, ...STILL, isOn: false });
        continue;
      }
      const back = 1 - Math.exp(-passed / (LOOSE + pin.held! * (HELD - LOOSE)));
      const next = { x: pin.x + back * (x - pin.x), y: pin.y + back * (y - pin.y) };
      pins.set(id, { ...next, facing, isLit, before: { dx: old.dx, dy: old.dy }, dx: (next.x - old.x) / passed, dy: (next.y - old.y) / passed, isOn: old.isOn });
    }
    const drift = { x: (at.x - swung.x) / passed, y: (at.y - swung.y) / passed };
    this.remember(glance.picture, at, track.righted, pins);
    return { ...track, ...glance, grey, at, drift, pins, apart: this.apart(lay, at) };
  }

  /** Puts the dots where the shape has them, by the last outline and by how far the colours went since. */
  private begin(glance: Glance): Track | undefined {
    const { last, moved } = this;
    const at = this.placeNow(glance.turn);
    if (!last || !at || !moved) return undefined;
    const { width, height } = glance.picture;
    const righted = { x: 0, y: 0, far: 1 };
    const dots = this.surface.places(last.lay, glance.turn ?? standIn(last), last.side - last.heading, at, width, height);
    const pins = new Map(dots.map(({ id, x, y, facing, isLit }) => [id, { x: x * width, y: y * height, facing, isLit, ...STILL, isOn: this.sure.has(id) }]));
    this.past = new WeakMap();
    this.remember(glance.picture, at, righted, pins);
    return { ...glance, grey: greyOf(glance.picture), lay: last.lay, at, righted, drift: { x: 0, y: 0 }, pins, apart: this.apart(last.lay, at) };
  }

  private remember(picture: Picture, { x, y, far }: At, righted: At, pins: Map<number, Dot>): void {
    this.past.set(picture, { at: { x: x - righted.x, y: y - righted.y, far: far / righted.far }, pins });
  }

  private apart(lay: number, { far }: At): number {
    return this.surface.apart(lay) / far;
  }

  /** The lit spots in the picture that came to the screen at `time`, or as the phone sees them now. Null when nobody knows where they are. */
  now(turn: Quaternion | undefined, time?: number): Shown | null {
    const { last, place, track } = this;
    if (!last || !place || place.off > MISFIT || (time !== undefined && time < this.lostAt + OUT)) return null;
    if (track?.lay === last.lay && time !== undefined) {
      const { picture: { width, height }, pins, lay, apart } = track;
      const ahead = Math.max(0, Math.min(MOST_AHEAD, time - track.time));
      const spots = [...pins].flatMap(([id, { x, y, dx, dy, before, facing, isLit, isOn }]) => (isLit && isOn ? [{ id, x: (x + steady(dx, before.dx) * ahead) / width, y: (y + steady(dy, before.dy) * ahead) / height, facing }] : []));
      return { lay, spots, apart };
    }
    const at = this.placeNow(turn);
    const view = at && this.surface.view(last.lay, turn ?? standIn(last), last.side - last.heading, at, this.size.width, this.size.height, at.far);
    return view ? { lay: last.lay, spots: view.spots, apart: view.apart } : null;
  }

  /** Where the middle of the object is by the last outline, with the phone turned like this. */
  private placeNow(turn: Quaternion | undefined): At | undefined {
    const { last, place, moved, turnThen, size: { width, height } } = this;
    if (!last || !place || !moved) return undefined;
    // It was looked for by what could be seen of it. That also goes across the picture when the phone goes around it, though the middle stays.
    const passed = !turnThen ? { dx: 0, dy: 0 } : this.surface.passing(last.lay, turnThen, turn ?? standIn(last), last.side - last.heading, place, width, height);
    return { x: place.x + moved.dx - passed.dx, y: place.y + (moved.dy * width) / height - passed.dy, far: place.far };
  }
}

/** Whether a place in the picture is on the object, or next to it. */
function isIn({ mask, width, height }: Outline, x: number, y: number): boolean {
  const near = Math.max(1, Math.round(Math.max(width, height) / LONGEST));
  for (const [a, b] of [[0, 0], [near, 0], [-near, 0], [0, near], [0, -near]]) {
    const [u, v] = [Math.floor(x * width) + a, Math.floor(y * height) + b];
    if (u >= 0 && v >= 0 && u < width && v < height && mask![v * width + u] >= INSIDE) return true;
  }
  return false;
}

const STILL = { dx: 0, dy: 0, before: { dx: 0, dy: 0 } };
/** The slower one of two speeds, or none when they go opposite ways. After a sudden move nobody knows how it goes on. */
const steady = (a: number, b: number) => (a * b <= 0 ? 0 : Math.abs(a) < Math.abs(b) ? a : b);

const plus = (a: At, b: At): At => ({ x: a.x + b.x, y: a.y + b.y, far: a.far * b.far });

/** Where a place in the picture goes when the phone is only turned. */
function swing({ x, y, far }: At, from: Quaternion | undefined, to: Quaternion | undefined, width: number, height: number): At {
  if (!from || !to) return { x, y, far };
  const focal = LENS * Math.max(width, height);
  const ray: Vec3 = [((x - 0.5) * width) / focal, ((y - 0.5) * height) / focal, 1];
  const [a, b, c] = turnBy(cameraOf(to, 0), turnBy(transpose(cameraOf(from, 0)), ray));
  return { x: 0.5 + (focal * a) / c / width, y: 0.5 + (focal * b) / c / height, far };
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
