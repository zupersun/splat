// How the object on the loading page turns: under a finger, on from a flick, and by itself.
// The viewer has its own (src/viewer/objectMotion.ts), but that needs the 3D library,
// which has not arrived yet while this is on the screen.

import { cross, dot, scale, type Vector } from './splats';

/** x, y, z, w */
export type Quaternion = [number, number, number, number];

/** Radians per second: a full turn takes 45 seconds. */
const BY_ITSELF = 0.14;
/** How far the object leans towards the viewer, so that its top shows. */
const LEAN = 0.5;
const START = -0.4;
/** Seconds for a flick to lose about two thirds of its speed. */
const GLIDE = 0.75;
/** Seconds until it has mostly stood up again, or is mostly back to turning by itself. */
const RIGHTING = 1.6;
const FASTEST = 7;
/** Only the last moments before letting go count as a flick. */
const FLICK = 0.1;

const UPRIGHT: Vector = [0, Math.cos(LEAN), Math.sin(LEAN)];
const FIRST = multiply(about([LEAN, 0, 0]), about([0, START, 0]));

export class Spin {
  rotation = FIRST;
  /** Radians per second, whoever moves it. */
  speed = 0;
  held = false;

  private flick: Vector = [0, 0, 0];
  private recent: { at: number; turn: Vector }[] = [];
  private moved = 0;
  private clock = 0;
  /** 0 just after a touch, 1 when it is left to itself. */
  private alone = 1;

  /** With `calm`, for people who ask for less motion, it moves only under a finger. */
  constructor(private readonly calm = false) {}

  /** Shows the front again, for the next object. */
  startAgain(): void {
    if (this.held) return;
    this.rotation = FIRST;
    this.flick = [0, 0, 0];
  }

  grab(): void {
    this.held = true;
    this.flick = [0, 0, 0];
    this.recent = [];
    this.alone = 0;
  }

  /** How far the near side moves right and down, in radians. */
  drag(right: number, down: number): void {
    const turn: Vector = [down, right, 0];
    this.turn(turn);
    this.moved += Math.hypot(...turn);
    this.recent.push({ at: this.clock, turn });
  }

  release(): void {
    this.held = false;
    if (this.calm) return;
    const last = this.recent.filter(({ at }) => this.clock - at <= FLICK);
    const sum = last.reduce<Vector>((all, { turn }) => [all[0] + turn[0], all[1] + turn[1], 0], [0, 0, 0]);
    const slower = Math.min(1 / FLICK, FASTEST / (Math.hypot(...sum) || 1));
    this.flick = scale(sum, slower);
  }

  step(seconds: number): void {
    this.clock += seconds;
    if (this.held || this.calm) {
      this.speed = this.moved / seconds;
      this.moved = 0;
      return;
    }
    this.moved = 0;
    this.alone += (1 - this.alone) * (1 - Math.exp(-seconds / RIGHTING));

    // The exact distance covered while slowing down, so a slow phone gets as far as a fast one.
    const slowed = Math.exp(-seconds / GLIDE);
    const glide = scale(this.flick, GLIDE * (1 - slowed));
    this.flick = scale(this.flick, slowed);
    this.turn(glide);

    const up = rotate(this.rotation, [0, 1, 0]);
    this.turn(scale(this.towardsUpright(up), this.alone * (1 - Math.exp(-seconds / RIGHTING))));
    const own = BY_ITSELF * this.alone * seconds;
    this.turn(scale(up, own));
    this.speed = Math.hypot(...glide.map((value, i) => value + up[i]! * own)) / seconds;
  }

  /** The turn that would make it stand upright, the short way. */
  private towardsUpright(up: Vector): Vector {
    const axis = cross(up, UPRIGHT);
    const size = Math.hypot(...axis);
    const angle = Math.atan2(size, dot(up, UPRIGHT));
    // Upside down every way is as short. Tipping it forwards is as good as any.
    return size > 1e-4 ? scale(axis, angle / size) : [angle, 0, 0];
  }

  /** Turns about the viewer's axes: the direction is the axis, the length the angle. */
  private turn(turn: Vector): void {
    const turned = multiply(about(turn), this.rotation);
    const size = Math.hypot(...turned);
    this.rotation = turned.map((value) => value / size) as Quaternion;
  }
}

export function rotate([x, y, z, w]: Quaternion, vector: Vector): Vector {
  const twice = scale(cross([x, y, z], vector), 2);
  const more = cross([x, y, z], twice);
  return [vector[0] + w * twice[0] + more[0], vector[1] + w * twice[1] + more[1], vector[2] + w * twice[2] + more[2]];
}

function about(turn: Vector): Quaternion {
  const angle = Math.hypot(...turn);
  return [...scale(turn, angle > 0 ? Math.sin(angle / 2) / angle : 0), Math.cos(angle / 2)];
}

function multiply([ax, ay, az, aw]: Quaternion, [bx, by, bz, bw]: Quaternion): Quaternion {
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}
