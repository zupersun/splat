// Works out which side of the object every picture shows, whoever moved: the
// person with the phone, or the object under their hand. The phone's own sense
// of direction tells how far the person went. Landmarks on the object tell how
// far it was turned meanwhile, because they stop moving along with the room.

import { lookAlikes, type Features, type LookAlike, type Sightings } from '../shape/cameras/features';
import { cross, dice, dot, multiply, solveSystem, transpose, turn, type Mat3, type Vec3 } from '../shape/vec';
import { LENS, rollAt, upFrom, uprightAxes, type Axes, type Quaternion } from './motion';

/** With fewer landmarks than this, a picture shows nothing. */
const BLANK = 8;

/** What one picture shows of the object. */
export interface Look {
  /** The side that faces the camera, in degrees from the first picture's, clockwise seen from above. */
  side: number;
  /** Which way the object is from the phone, in degrees, clockwise. */
  heading: number;
  /** Headings can only be compared when these are the same. After a pause the phone may count from a new zero. */
  zero: number;
  /** Landmarks on and beside the object went the way of the room since the picture before, so nobody turned it. */
  stayed: boolean;
  /** Degrees that the camera looks down. Always the same without a motion sensor: the guess wanders by 15 degrees, and then sides from before would seem new. */
  down: number;
  /** How often the object had been put down differently by then. */
  stand: number;
  /** Nobody looked at the picture. The side is from the phone's sense of direction alone, and a turned object goes unnoticed. */
  blind?: boolean;
  /** A hand is moving or covering the object, or it cannot be made out for another reason. */
  unsure: boolean;
  /** This side was seen before, and at least a few others since: the object went all the way round. */
  round: boolean;
  /** Put down differently, but showing a side from before. */
  known: boolean;
  /** Put down differently, and nobody knows how far it was turned. */
  guessed: boolean;
  /** The object and what is around it are one upright plane, like a poster on a wall. */
  flat: boolean;
  /** Where the object is, in shares of the picture. */
  place: { x: number; y: number };
}

/** A small copy of a picture, with red, green and blue from 0 to 255. */
export interface Small {
  width: number;
  height: number;
  rgb: Uint8Array | Uint8ClampedArray;
}

/** Where the object is in one of the pictures, by its outline. In shares of the picture. */
export interface Place {
  picture: number;
  x: number;
  y: number;
}

/** What is known about where the object is. */
export interface Aim {
  /** Number of this picture in the scan. */
  picture?: number;
  tap?: { x: number; y: number };
  /** An outline comes a moment after its picture. These have come since the last picture that was looked at. */
  outlined?: Place[];
  /** The first picture after a pause. The phone or the object may be anywhere by now, and iPhones may count their direction from a new zero. */
  afterPause?: boolean;
}

interface Sight {
  picture: number;
  all: Features;
  rays: Vec3[];
  /** Turns directions in the room into directions from the camera. */
  hold: Mat3;
  small: Small;
  /** The object's surroundings, to be found again in another picture. */
  patch: Float32Array;
  /** Of the object, in shares of the picture. */
  x: number;
  y: number;
  /** Where up is as the camera sees it. Unknown without a motion sensor. */
  up?: Axes;
  /** How far the phone is rolled there, in radians, see `rollAt`. */
  roll: number;
  /** Which way the object is from the camera, in degrees, clockwise. */
  heading: number;
  down: number;
  side: number;
  stand: number;
  unsure: boolean;
}

const DEGREES = Math.PI / 180;
/** How a phone is usually held, for one that does not say. */
const USUAL_HOLD: Quaternion = [Math.sin(27.5 * DEGREES), 0, 0, Math.cos(27.5 * DEGREES)];
/** Pixels that a landmark may be off the line on which it must be. */
const OFF = 2.5;
const TRIES = 40;
/** Landmarks compared, those closest to the object. */
const CLOSEST = 250;
/** Of these, those that most likely are on it, as a share of the picture's width. */
const REACH = 0.17;
/** Matches that must agree before landmarks say where the object went. */
const ENOUGH = 6;
/** And that it was turned: two different sides agree on up to 6 by chance. */
const TURN_ENOUGH = 9;
const MOST_TURN = 60;
/** Width of the patch around the object, as a share of the picture's width, and its size. */
const PATCH = 0.34;
const PATCH_PIXELS = 20;
/** The object looks the same from cameras at most this many degrees apart. */
const NEARBY = 12;
/** How alike the object usually looks in two pictures of the same side, from 0 to 1, and how much less says that it is another one. */
const USUAL = 0.93;
const OTHER = 0.09;
const SAME = 0.05;
/** Every degree between two cameras makes the same side look this much less alike. */
const LESS_ALIKE = 0.009;
/** Degrees that a turn of unknown size counts as. Counting too much would end the scan too early. */
const UNSEEN_TURN = 45;
/** Turned this many degrees or more since, a side from earlier means all the way round. */
const ROUND = 250;
/** Degrees between two pictures that show whether what is in them is one wall. Closer together everything looks flat. */
const FLAT_FROM = 20;
const FLAT_TO = 45;
/** Pictures compared for that, landmarks as a share of the picture's width around the object, and how many must fit. */
const FLAT_TRIES = 8;
const FLAT_REACH = 0.6;
const FLAT_FITS = 0.8;
const PLANE_OFF = 8;
/** The tapped place slides off the object over time. Every picture, it goes back this share of the way to the middle of the picture, where people keep the object. */
const TO_MIDDLE = 0.08;
/** This much less alike than usual is another side for certain. Pictures from just now say nothing about that. */
const STRANGE = 0.35;
const JUST_NOW = 4;
/** Landmarks of older pictures are let go: together they would take some 50 MB. */
const KEEP_LANDMARKS = 30;
const NO_LANDMARKS: Features = { n: 0, x: new Float32Array(0), y: new Float32Array(0), scale: new Float32Array(0), angle: new Float32Array(0), look: new Uint8Array(0) };

/** All that a SideFinder has worked out, as plain data. */
export type Findings = object;

export class SideFinder {
  private readonly sights: Sight[] = [];
  private usual = USUAL;
  private stand = 0;
  /** Which way the object was turned last, 1 or -1. */
  private way = 1;
  private offset = 0;
  /** How far the object was turned since it last lay still, and whether every step of that was measured. */
  private moving: { angle: number; followed: boolean; disturbed: boolean; paused: boolean } | undefined;
  /** Sights from here on count their direction from the same zero. */
  private since = 0;
  private zero = 0;
  /** Pictures in a row that look nothing like older ones from the same spot. */
  private strange = 0;
  /** Pictures that did and did not look like a wall. */
  private flat = { yes: 0, no: 0 };
  /** Outlines say where the object is. */
  private outlined = false;
  private last: Look | undefined;
  /** For the bench. */
  trace = '';

  /** Goes on where another one stopped. */
  static from(findings: Findings): SideFinder {
    return Object.assign(new SideFinder(), findings);
  }

  get findings(): Findings {
    return { ...this };
  }

  add(sightings: Sightings, small: Small, held: Quaternion | undefined, aim: Aim): Look {
    // Something covers the lens, or it is dark. The next picture is compared with the one before this.
    if (this.last && sightings.n < BLANK && !aim.afterPause) return { ...this.last, unsure: true, stayed: false, round: false, known: false, guessed: false };
    return (this.last = this.look(sightings, small, held, aim));
  }

  private look(sightings: Sightings, small: Small, held: Quaternion | undefined, aim: Aim): Look {
    const { width, height } = sightings;
    for (const place of aim.outlined ?? []) this.putRight(place);
    const hold = roomToCamera(held ?? USUAL_HOLD);
    const before = this.sights.at(-1);
    this.trace = '';
    const sight: Sight = {
      picture: aim.picture ?? this.sights.length, all: sightings, rays: Array.from({ length: sightings.n }, (_, i) => rayTo(sightings.x[i], sightings.y[i], width, height)), hold, small,
      patch: new Float32Array(0), x: 0.5, y: 0.5, up: held && upFrom(held), roll: 0, heading: 0, down: 0, side: 0, stand: this.stand, unsure: false,
    };
    const exact = aim.outlined?.find((place) => place.picture === aim.picture) ?? aim.tap;
    let turned = 0;
    let still = false;
    let calm = false;
    if (before) {
      if (!held) sight.hold = this.guessHold(before, sight);
      const marks = this.compare(before, sight);
      ({ turned, still, calm } = marks);
      if (aim.afterPause) {
        turned = 0; // It would be the phone's new zero.
        this.zero++;
      } else Object.assign(sight, { x: before.x + marks.dx, y: before.y + marks.dy });
    }
    if (exact) Object.assign(sight, { x: exact.x, y: exact.y });
    this.aimAt(sight);
    let round = false;
    let known = false;
    let guessed = false;
    if (before) {
      // Compared with the last pictures of this side that were taken from about here.
      const here = this.sights.slice(this.since).filter((s) => s.stand === this.stand && !s.unsure && nearby(s, sight));
      const refs = here.slice(-3);
      let best = { alike: -1, x: sight.x, y: sight.y };
      for (const ref of refs) {
        const found = find(ref.patch, sight, exact ? 1 : 4);
        found.alike += LESS_ALIKE * apart(ref, sight);
        if (found.alike > best.alike) best = found;
      }
      const older = this.sights.slice(0, -JUST_NOW);
      const once = here.filter((s) => older.includes(s)).slice(-3).map((s) => find(s.patch, sight, exact ? 1 : 4).alike + LESS_ALIKE * apart(s, sight));
      this.strange = once.length && Math.max(...once) < this.usual - STRANGE ? this.strange + 1 : 0;
      this.trace += `alike ${best.alike.toFixed(2)}/${refs.length} usual ${this.usual.toFixed(2)} `;
      const other = refs.length > 0 && best.alike < this.usual - STRANGE;
      // Around an object that nobody touches, everything stays where it was.
      const untouched = calm && !other && !this.moving?.disturbed && !this.moving?.angle;
      const same = !turned && (!aim.afterPause || (still && calm)) && (untouched || (refs.length ? best.alike >= this.usual - (this.moving?.angle ? SAME : OTHER) || (still && !before.unsure) : !before.unsure));
      if (same) {
        this.moving = undefined;
        if (best.alike >= this.usual - OTHER) {
          this.usual += 0.15 * (Math.max(0.8, Math.min(0.97, best.alike)) - this.usual);
          if (!exact) this.aimAt(Object.assign(sight, { x: best.x, y: best.y }));
        }
      } else {
        // The object is being turned, or a hand covers it. How far it went shows when two pictures in a row agree again.
        this.moving ??= { angle: 0, followed: true, disturbed: false, paused: false };
        if (aim.afterPause) {
          Object.assign(this.moving, { followed: false, disturbed: true, paused: true });
          this.since = this.sights.length;
        }
        if (!calm) this.moving.disturbed = true;
        this.moving.angle += turned;
        if (!turned && !still) this.moving.followed = false;
        const settled = before.unsure && !turned && nearby(before, sight) ? find(before.patch, sight, exact ? 1 : 4) : undefined;
        this.trace += `moving ${this.moving.angle}${this.moving.followed ? '' : '+'} settled ${still} ${settled?.alike.toFixed(2)} `;
        if (before.unsure && !turned && calm && (still || (settled && settled.alike >= this.usual - OTHER))) {
          if (settled && settled.alike >= this.usual - OTHER && !exact) this.aimAt(Object.assign(sight, { x: settled.x, y: settled.y }));
          let again = { alike: -1, from: undefined as Sight | undefined };
          for (const old of this.sights) {
            if (old.unsure || Math.abs(old.down - sight.down) > NEARBY) continue;
            const { alike } = find(old.patch, sight, exact ? 1 : 4);
            if (alike > again.alike) again = { alike, from: old };
          }
          this.trace += `again ${again.alike.toFixed(2)} `;
          const old = again.alike >= this.usual - SAME ? again.from : undefined;
          const { angle, followed, disturbed, paused } = this.moving;
          if (angle) this.way = Math.sign(angle);
          // Nothing ever covered the object or shook the picture, and it does not look like another side: nobody touched it.
          const by = !disturbed && !angle && !other ? 0 : followed && angle ? angle : this.way * Math.max(best.alike < 0.5 ? UNSEEN_TURN : 35, Math.abs(angle));
          known = !!old;
          round = !!old && !paused && Math.abs(sight.heading + this.offset + by - old.side) >= ROUND;
          this.offset = old ? old.side - sight.heading : this.offset + by;
          if (by && old?.stand !== this.stand) this.stand++;
          Object.assign(before, { unsure: false, stand: this.stand, side: before.heading + this.offset });
          this.moving = undefined;
          guessed = !old && !!by && !(followed && angle);
          this.strange = 0;
          this.trace += old ? `BACK to ${old.stand}` : `NEW by ${by}`;
        } else sight.unsure = true;
      }
      // Turned or laid down between two pictures, without anybody seeing it.
      if (!sight.unsure && this.strange >= 2) {
        this.stand++;
        this.strange = 0;
        this.offset += this.way * UNSEEN_TURN;
        guessed = true;
        this.trace += 'STRANGE';
      }
    } else this.offset = -sight.heading;
    if (!exact && !sight.unsure && !this.outlined) this.aimAt(Object.assign(sight, { x: sight.x + (0.5 - sight.x) * TO_MIDDLE, y: sight.y + (0.5 - sight.y) * TO_MIDDLE }));
    sight.stand = this.stand;
    sight.side = sight.heading + this.offset;
    if (!sight.unsure) this.tryWall(sight);
    this.sights.push(sight);
    const old = this.sights.at(-KEEP_LANDMARKS);
    if (old) Object.assign(old, { all: NO_LANDMARKS, rays: [] });
    const { yes, no } = this.flat;
    return { side: sight.side, heading: sight.heading, zero: this.zero, stayed: still, down: held ? sight.down : 0, stand: sight.stand, unsure: sight.unsure, round, known, guessed, flat: yes >= 3 && yes > 2 * no, place: { x: sight.x, y: sight.y } };
  }

  /** Following the object from picture to picture adds up small mistakes. An outline takes them out, from its picture on. */
  private putRight({ picture, x, y }: Place): void {
    const from = this.sights.findIndex((s) => s.picture === picture);
    if (from < 0) return;
    this.outlined = true;
    const by = { x: x - this.sights[from].x, y: y - this.sights[from].y };
    for (const sight of this.sights.slice(from)) {
      const before = sight.heading;
      this.aimAt(Object.assign(sight, { x: sight.x + by.x, y: sight.y + by.y }));
      sight.side += sight.heading - before;
    }
  }

  private tryWall(sight: Sight): void {
    const { yes, no } = this.flat;
    if (yes + no >= FLAT_TRIES) return;
    const from = this.sights.slice(this.since).find((s) => {
      const apart = Math.abs(turnTo(s.heading, sight.heading));
      return s.all.n > 0 && !s.unsure && s.stand === sight.stand && apart >= FLAT_FROM && apart <= FLAT_TO;
    });
    if (!from) return;
    const w = 540;
    const near = Array.from({ length: from.all.n }, (_, i) => i).filter((i) => Math.hypot(from.all.x[i] - from.x * w, from.all.y[i] - (from.y * w * from.small.height) / from.small.width) < FLAT_REACH * w);
    const pairs = lookAlikes(sight.all, choose(from.all, near)).map((m) => ({ a: near[m.b], b: m.a }));
    const agree = fit(from, sight, pairs, 0);
    if (agree.length < 16) return;
    let wall = 0;
    for (let a = 0; a < 180; a += 10) wall = Math.max(wall, onPlane(from, sight, agree, [Math.cos(a * DEGREES), Math.sin(a * DEGREES), 0]));
    const table = onPlane(from, sight, agree, [0, 0, 1]);
    this.trace += `flat ${wall}/${table}/${agree.length} `;
    if (wall >= agree.length * FLAT_FITS && wall > table * 1.3) this.flat.yes++;
    else this.flat.no++;
  }

  /** Without a motion sensor, the turn on which most landmarks of the room agree has to do. */
  private guessHold(before: Sight, sight: Sight): Mat3 {
    const every = Math.ceil(before.all.n / 200);
    const some = Array.from({ length: Math.floor(before.all.n / every) }, (_, i) => i * every);
    const pairs = lookAlikes(sight.all, choose(before.all, some)).map((m) => ({ a: some[m.b], b: m.a }));
    let best = { agree: 0, hold: before.hold };
    for (let tilt = -6; tilt <= 6; tilt += 3) {
      const leaned = multiply(aroundRight(tilt), before.hold);
      for (let angle = -30; angle <= 30; angle += 3) {
        const hold = multiply(leaned, aroundUp(angle));
        const agree = fit(before, { ...sight, hold }, pairs, 0).length - 0.02 * Math.abs(angle);
        if (agree > best.agree) best = { agree, hold };
      }
    }
    this.trace += `guess ${best.agree.toFixed(0)}/${pairs.length} `;
    return best.hold;
  }

  private aimAt(sight: Sight): void {
    const { width, height } = sight.small;
    const ray = rayTo(sight.x * width, sight.y * height, width, height);
    const [east, north, up] = turn(transpose(sight.hold), ray);
    const heading = Math.atan2(east, north) / DEGREES;
    // Counts on past half a circle.
    const last = (this.sights.includes(sight) ? sight : this.sights.at(-1))?.heading ?? heading;
    sight.heading = last + turnTo(last, heading);
    sight.down = Math.atan2(-up, Math.hypot(east, north)) / DEGREES;
    sight.roll = sight.up ? rollAt(sight.up, ray) : 0;
    sight.patch = patchAt(sight.small, sight.x, sight.y, sight.roll);
  }

  /** What the landmarks say: where the object went in the picture, and whether it was turned. */
  private compare(from: Sight, to: Sight): { turned: number; still: boolean; calm: boolean; dx: number; dy: number } {
    const { width, height } = to.small;
    const [w, h] = [540, 540 * height / width];
    const far = Array.from({ length: from.all.n }, (_, i) => Math.hypot(from.all.x[i] - from.x * w, from.all.y[i] - from.y * h));
    const close = far.map((_, i) => i).sort((a, b) => far[a] - far[b]).slice(0, CLOSEST);
    const pairs = lookAlikes(to.all, choose(from.all, close)).map((m) => ({ a: close[m.b], b: m.a }));
    const still = fit(from, to, pairs, 0);
    const own = pairs.filter((m) => far[m.a] < REACH * w);
    const ownStill = own.filter((m) => still.includes(m)).length;
    let best = { agree: [] as LookAlike[], angle: 0 };
    if (ownStill < own.length * 0.7 && own.length >= TURN_ENOUGH) {
      const tryTurn = (angle: number) => {
        const agree = fit(from, to, own, angle);
        if (agree.length > best.agree.length) best = { agree, angle };
      };
      tryTurn(0);
      for (let a = 10; a <= MOST_TURN; a += 10) for (const s of [-a, a]) tryTurn(s);
      const middle = best.angle;
      for (const by of [-6, -3, 3, 6]) tryTurn(middle + by);
    }
    this.trace += `marks ${still.length}/${pairs.length} own ${ownStill}/${own.length} turn ${best.agree.length}@${best.angle} `;
    const turned = Math.abs(best.angle) >= 7 && best.agree.length >= Math.max(TURN_ENOUGH, own.length * 0.6) && best.agree.length >= ownStill + Math.max(5, own.length * 0.2);
    const around = turned ? best.agree : still;
    if (around.length < ENOUGH) return { turned: 0, still: false, calm: false, dx: 0, dy: 0 };
    let [sum, dx, dy] = [0, 0, 0];
    for (const m of around) {
      const weight = 1 / (1 + (far[m.a] / (0.15 * w)) ** 4);
      sum += weight;
      dx += weight * (to.all.x[m.b] - from.all.x[m.a]);
      dy += weight * (to.all.y[m.b] - from.all.y[m.a]);
    }
    return { turned: turned ? best.angle : 0, still: ownStill >= 10 && ownStill >= own.length * 0.7, calm: still.length >= 20 && still.length >= pairs.length * 0.75, dx: dx / sum / w, dy: dy / sum / h };
  }
}

const nearby = (a: Sight, b: Sight) => Math.abs(turnTo(a.heading, b.heading)) <= NEARBY && Math.abs(a.down - b.down) <= NEARBY;

/** The colours around a place, upright, and evened out so that two of them multiply to 1 when they are the same, whatever the light. */
function patchAt({ width, height, rgb }: Small, x: number, y: number, roll: number, size = PATCH): Float32Array {
  const n = PATCH_PIXELS;
  const { right, down } = uprightAxes(roll);
  const out = new Float32Array(n * n * 3);
  let to = 0;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const [across, along] = [((i + 0.5) / n - 0.5) * size * width, ((j + 0.5) / n - 0.5) * size * width];
      const u = Math.max(0, Math.min(width - 1.001, x * width + across * right[0] + along * down[0] - 0.5));
      const v = Math.max(0, Math.min(height - 1.001, y * height + across * right[1] + along * down[1] - 0.5));
      const [a, b] = [Math.floor(u), Math.floor(v)];
      const [p, q] = [u - a, v - b];
      const at = (b * width + a) * 3;
      const under = at + width * 3;
      for (let k = 0; k < 3; k++) out[to++] = (rgb[at + k] * (1 - p) + rgb[at + 3 + k] * p) * (1 - q) + (rgb[under + k] * (1 - p) + rgb[under + 3 + k] * p) * q;
    }
  }
  for (let k = 0; k < 3; k++) {
    let mean = 0;
    for (let i = k; i < out.length; i += 3) mean += out[i];
    mean /= n * n;
    for (let i = k; i < out.length; i += 3) out[i] -= mean;
  }
  const size2 = Math.sqrt(out.reduce((sum, v) => sum + v * v, 0)) || 1;
  return out.map((v) => v / size2);
}

/** Looks for a patch around the place where the object should be. */
function find(patch: Float32Array, { small, x, y, roll }: Pick<Sight, 'small' | 'x' | 'y' | 'roll'>, far: number): { alike: number; x: number; y: number } {
  let best = { alike: -1, x, y, size: PATCH };
  const look = (u: number, v: number, size: number) => {
    const other = patchAt(small, u, v, roll, size);
    let alike = 0;
    for (let i = 0; i < patch.length; i++) alike += patch[i] * other[i];
    if (alike > best.alike) best = { alike, x: u, y: v, size };
  };
  const tall = small.width / small.height;
  for (let j = -far; j <= far; j++) for (let i = -far; i <= far; i++) look(x + i * 0.035, y + j * 0.035 * tall, PATCH);
  for (const step of [0.018, 0.009]) {
    const { x: u, y: v } = best;
    for (const size of [0.92, 1, 1.09]) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) look(u + i * step, v + j * step * tall, PATCH * size);
  }
  return best;
}

/** How many matches lie on one plane that faces this way in the room. */
function onPlane(from: Sight, to: Sight, pairs: LookAlike[], facing: Vec3): number {
  const n = turn(from.hold, facing);
  const R = multiply(to.hold, transpose(from.hold));
  const rows = pairs.map((m) => {
    const [x, y] = [from.rays[m.a], to.rays[m.b]];
    return { p: turn(R, x), near: dot(n, x), y };
  });
  let use = rows;
  // On a plane, the camera's movement shifts every spot by as much as the spot is near.
  for (let round = 0; ; round++) {
    const A = new Float64Array(9), b = new Float64Array(3);
    for (const { p, near, y } of use) {
      for (const [r, k] of [[[near, 0, -y[0] * near], y[0] * p[2] - p[0]], [[0, near, -y[1] * near], y[1] * p[2] - p[1]]] as [number[], number][]) {
        for (let i = 0; i < 3; i++) {
          for (let j = 0; j < 3; j++) A[i * 3 + j] += r[i] * r[j];
          b[i] += r[i] * k;
        }
      }
    }
    const t = solveSystem(A, b);
    const off = rows.map(({ p, near, y }) => {
      const z = p[2] + t[2] * near;
      return Math.hypot((p[0] + t[0] * near) / z - y[0], (p[1] + t[1] * near) / z - y[1]) * LENS * 960;
    });
    if (round === 4) return off.filter((v) => v < PLANE_OFF).length;
    const typical = [...off].sort((p, q) => p - q)[off.length >> 1];
    use = rows.filter((_, i) => off[i] <= Math.max(PLANE_OFF, typical));
  }
}

/** The matches that fit when the object was turned so far, and the camera moved whichever way suits most of them. */
function fit(from: Sight, to: Sight, pairs: LookAlike[], degrees: number): LookAlike[] {
  const n = pairs.length;
  if (n < 3) return [];
  const R = multiply(to.hold, multiply(aroundUp(degrees), transpose(from.hold)));
  const before = pairs.map((m) => turn(R, from.rays[m.a]));
  const square = pairs.map((m, i): Vec3 => cross(before[i], to.rays[m.b]));
  const random = dice(n);
  const limit = OFF / LENS / 960;
  let best: number[] = [];
  for (let round = 0; round < TRIES; round++) {
    const way = cross(square[Math.floor(random() * n)], square[Math.floor(random() * n)]);
    if (Math.hypot(...way) < 1e-9) continue;
    const agree: number[] = [];
    for (let i = 0; i < n; i++) {
      // Sampson's distance, for a camera that first turns and then moves.
      const [a, b, s] = [before[i], to.rays[pairs[i].b], square[i]];
      const off = s[0] * way[0] + s[1] * way[1] + s[2] * way[2];
      const e0 = way[1] * a[2] - way[2] * a[1], e1 = way[2] * a[0] - way[0] * a[2];
      const f0 = way[1] * b[2] - way[2] * b[1], f1 = way[2] * b[0] - way[0] * b[2];
      if (Math.abs(off) < limit * Math.sqrt(e0 * e0 + e1 * e1 + f0 * f0 + f1 * f1)) agree.push(i);
    }
    if (agree.length > best.length) best = agree;
  }
  return best.map((i) => pairs[i]);
}

const rayTo = (x: number, y: number, width: number, height: number): Vec3 => {
  const focal = LENS * Math.max(width, height);
  return [(x - width / 2) / focal, (y - height / 2) / focal, 1];
};

/** Degrees from one direction to another, at most half a circle either way. */
export const turnTo = (from: number, to: number) => ((((to - from + 180) % 360) + 360) % 360) - 180;

function aroundUp(degrees: number): Mat3 {
  const [c, s] = [Math.cos(degrees * DEGREES), Math.sin(degrees * DEGREES)];
  return [c, -s, 0, s, c, 0, 0, 0, 1];
}

function aroundRight(degrees: number): Mat3 {
  const [c, s] = [Math.cos(degrees * DEGREES), Math.sin(degrees * DEGREES)];
  return [1, 0, 0, 0, c, -s, 0, s, c];
}

/** The sensor counts y up and z towards the person, the camera y down and z away. */
function roomToCamera([x, y, z, w]: Quaternion): Mat3 {
  return [
    1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w),
    -2 * (x * y - z * w), -1 + 2 * (x * x + z * z), -2 * (y * z + x * w),
    -2 * (x * z + y * w), -2 * (y * z - x * w), -1 + 2 * (x * x + y * y),
  ];
}

function choose({ x, y, scale, angle, look }: Features, which: number[]): Features {
  const looks = new Uint8Array(which.length * 128);
  which.forEach((i, to) => looks.set(look.subarray(i * 128, i * 128 + 128), to * 128));
  const pick = (values: Float32Array) => Float32Array.from(which, (i) => values[i]);
  return { n: which.length, x: pick(x), y: pick(y), scale: pick(scale), angle: pick(angle), look: looks };
}

/** In shares of the picture. */
export function middleOf({ mask, width, height }: { mask: Uint8Array | null; width: number; height: number }): { x: number; y: number } | undefined {
  if (!mask) return undefined;
  let [sumX, sumY, n] = [0, 0, 0];
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] < 128) continue;
    sumX += i % width;
    sumY += Math.floor(i / width);
    n++;
  }
  return n ? { x: (sumX / n + 0.5) / width, y: (sumY / n + 0.5) / height } : undefined;
}

const apart = (a: Sight, b: Sight) => Math.hypot(turnTo(a.heading, b.heading), a.down - b.down);
