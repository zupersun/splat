// How the object turns: under a finger, after letting go, by itself, and back to the start.
// Turns are always about the viewer's own axes and added on top of the current rotation,
// so there is no top or bottom to get stuck at.

import { Quaternion, Vector3 } from 'three';
import { clampZoom } from './framing';

/** Seconds without a touch before the object starts turning by itself again. */
export const IDLE_AFTER = 8;
/** Radians per second: a full turn takes about half a minute. */
const IDLE_SPEED = 0.22;
const IDLE_EASE = 1;

/** Seconds for a spin to lose about two thirds of its speed. */
const GLIDE = 0.5;
const FASTEST = 12;
/** Slower than this is invisible, so call it stopped. */
const SLOWEST = 0.01;
/** Only the last moments before letting go count as a flick. */
const FLICK_WINDOW = 0.1;

const ZOOM_EASE = 0.07;
const RETURN_TIME = 0.8;

const UP = new Vector3(0, 1, 0);
const FRONT = new Vector3(0, 0, 1);

export class ObjectMotion {
  readonly orientation: Quaternion;
  /** Distance compared to the starting view. */
  zoom = 1;
  held = false;

  private readonly start: Quaternion;
  private zoomTarget = 1;
  private readonly spin = new Vector3();
  private idleSpeed = 0;
  /** It turns from the moment it appears, until the first touch. */
  private quiet = Infinity;
  private clock = 0;
  private recent: { at: number; turn: Vector3 }[] = [];
  private back: { orientation: Quaternion; zoom: number; time: number } | null = null;

  /**
   * With `calm`, for people who ask for reduced motion, it moves only while asked to.
   * `towardsViewer` is the axis that two twisting fingers turn it about.
   */
  constructor(
    start: Quaternion,
    private readonly calm = false,
    private readonly towardsViewer = FRONT,
  ) {
    this.start = start.clone();
    this.orientation = start.clone();
  }

  grab(): void {
    this.interrupt();
    this.held = true;
    this.recent = [];
  }

  /** Radians that the near side moves right and down, and anticlockwise for `twist`. */
  turn(right: number, down: number, twist = 0): void {
    const turn = new Vector3(down, right, 0).addScaledVector(this.towardsViewer, twist);
    this.apply(turn);
    this.recent.push({ at: this.clock, turn });
  }

  release(): void {
    this.held = false;
    this.quiet = 0;
    if (this.calm) return;
    const flick = this.recent.filter(({ at }) => this.clock - at <= FLICK_WINDOW);
    this.spin.set(0, 0, 0);
    for (const { turn } of flick) this.spin.add(turn);
    this.spin.divideScalar(FLICK_WINDOW).clampLength(0, FASTEST);
  }

  /** A nudge from the keyboard, gliding to a stop after about this many radians. */
  push(right: number, down: number): void {
    const spin = this.spin.clone();
    this.interrupt();
    if (this.calm) this.apply(new Vector3(down, right, 0));
    else this.spin.copy(spin).add(new Vector3(down, right, 0).divideScalar(GLIDE)).clampLength(0, FASTEST);
  }

  zoomBy(factor: number): void {
    this.quiet = 0;
    this.back = null;
    this.zoomTarget = clampZoom(this.zoomTarget * factor);
    if (this.calm) this.zoom = this.zoomTarget;
  }

  goBack(): void {
    this.interrupt();
    this.back = { orientation: this.orientation.clone(), zoom: this.zoom, time: this.calm ? RETURN_TIME : 0 };
    this.zoomTarget = 1;
  }

  step(seconds: number): void {
    this.clock += seconds;
    this.quiet = this.held ? 0 : this.quiet + seconds;
    if (this.back) {
      this.stepBack(this.back, seconds);
      return;
    }
    this.zoom += (this.zoomTarget - this.zoom) * (1 - Math.exp(-seconds / ZOOM_EASE));
    if (this.held) return;

    // The exact distance covered while slowing down, so a slow phone glides as far as a fast one.
    const slowed = Math.exp(-seconds / GLIDE);
    if (this.spin.lengthSq() > 0) this.apply(this.spin.clone().multiplyScalar(GLIDE * (1 - slowed)));
    this.spin.multiplyScalar(slowed);
    if (this.spin.length() < SLOWEST) this.spin.set(0, 0, 0);

    if (this.calm || this.quiet < IDLE_AFTER) return;
    this.idleSpeed += (IDLE_SPEED - this.idleSpeed) * (1 - Math.exp(-seconds / IDLE_EASE));
    this.apply(UP.clone().multiplyScalar(this.idleSpeed * seconds));
  }

  private stepBack(back: NonNullable<typeof this.back>, seconds: number): void {
    back.time = Math.min(RETURN_TIME, back.time + seconds);
    const t = back.time / RETURN_TIME;
    const eased = t * t * (3 - 2 * t);
    this.orientation.slerpQuaternions(back.orientation, this.start, eased);
    this.zoom = back.zoom ** (1 - eased);
    if (t === 1) this.back = null;
  }

  private interrupt(): void {
    this.quiet = 0;
    this.idleSpeed = 0;
    this.spin.set(0, 0, 0);
    this.back = null;
    this.zoomTarget = this.zoom;
  }

  /** Rotates by a vector: its direction is the axis and its length the angle. */
  private apply(turn: Vector3): void {
    const angle = turn.length();
    if (angle === 0) return;
    const rotation = new Quaternion().setFromAxisAngle(turn.clone().divideScalar(angle), angle);
    this.orientation.premultiply(rotation).normalize();
  }
}
