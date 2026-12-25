// Lets the view lean a little as the phone tilts, as if looking through a window.

import { Quaternion } from 'three';

/** The furthest the view leans, in radians. */
export const PARALLAX_MAX = 0.12;
const GAIN = 0.6;
/** Seconds to catch up with the phone. Hides the sensor's jitter. */
const SMOOTH = 0.12;
/** Seconds to accept a new way of holding the phone as the middle. */
const RECENTRE = 3;

const ease = (seconds: number, over: number) => 1 - Math.exp(-seconds / over);

export class Parallax {
  /** Radians the viewer moves around the object: right, and up from below. */
  yaw = 0;
  pitch = 0;

  private middle: Quaternion | null = null;
  private latest: Quaternion | null = null;
  private screenAngle = 0;
  private wasHeld = false;

  /** `phone` is how the phone is turned. `screenAngle` is how the page is turned on it, in degrees. */
  read(phone: Quaternion, screenAngle: number): void {
    // Turning the page over is not a lean.
    if (!this.middle || screenAngle !== this.screenAngle) this.middle = phone.clone();
    this.latest = phone.clone();
    this.screenAngle = screenAngle;
  }

  step(seconds: number, held: boolean): void {
    if (!this.latest || !this.middle) return;
    if (held) {
      this.wasHeld = true;
      return;
    }
    if (this.wasHeld) {
      this.wasHeld = false;
      this.keepLeanFrom(this.latest);
    }
    this.middle.slerp(this.latest, ease(seconds, RECENTRE));

    const { x, y, w } = this.middle.clone().invert().multiply(this.latest);
    const side = w < 0 ? -2 : 2;
    const [right, up] = turnPlane(x * side, y * side, this.screenAngle);
    this.pitch += (limit(right) - this.pitch) * ease(seconds, SMOOTH);
    this.yaw += (limit(up) - this.yaw) * ease(seconds, SMOOTH);
  }

  /** Moves the middle so that the present lean is right for how the phone is held now. */
  private keepLeanFrom(phone: Quaternion): void {
    const [x, y] = turnPlane(unlimit(this.pitch), unlimit(this.yaw), -this.screenAngle);
    this.middle = phone.clone().multiply(new Quaternion(-x / 2, -y / 2, 0, 1).normalize());
  }
}

/** Flattens out near the maximum, so there is no edge to bump into. */
const limit = (angle: number) => PARALLAX_MAX * Math.tanh((angle * GAIN) / PARALLAX_MAX);
const unlimit = (lean: number) =>
  (PARALLAX_MAX * Math.atanh(Math.max(-0.99, Math.min(0.99, lean / PARALLAX_MAX)))) / GAIN;

function turnPlane(x: number, y: number, degrees: number): [number, number] {
  const a = (degrees * Math.PI) / 180;
  return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
}
