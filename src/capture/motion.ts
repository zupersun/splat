// Reads the phone's own sense of how it is turned. The scan uses it to leave no
// gaps, and the build to catch camera positions that the solver got wrong.

import type { Turned } from '../device/quarters';

/** x, y, z, w. */
export type Quaternion = [number, number, number, number];

const RADIANS = Math.PI / 180;

/** The browser's three angles as one rotation, from phone to world. They are turns about z, then x, then y. */
export function orientationToQuaternion(alpha: number, beta: number, gamma: number): Quaternion {
  const [sz, sx, sy] = [alpha, beta, gamma].map((v) => Math.sin((v * RADIANS) / 2));
  const [cz, cx, cy] = [alpha, beta, gamma].map((v) => Math.cos((v * RADIANS) / 2));
  return [cz * sx * cy - sz * cx * sy, cz * cx * sy + sz * sx * cy, sz * cx * cy + cz * sx * sy, cz * cx * cy - sz * sx * sy];
}

/** Which way the camera faces, as a share of a full circle, clockwise. */
export function headingOf([x, y, z, w]: Quaternion): number {
  // The camera looks along the phone's own -z.
  const east = -2 * (x * z + y * w);
  const north = -2 * (y * z - x * w);
  return Math.atan2(east, north) / (2 * Math.PI);
}

/** Along the camera's own axes. */
export type Axes = [right: number, down: number, forward: number];

/** Where up is as the camera sees it. */
export function upFrom([x, y, z, w]: Quaternion): Axes {
  return [2 * (x * z - y * w), -2 * (y * z + x * w), 2 * (x * x + y * y) - 1];
}

/**
 * How far clockwise the phone is rolled, in radians: 0 when up in the room, see
 * `upFrom`, is up in the picture, at the place that `ray` leads to. That place matters when
 * the camera looks down steeply, because there up is another way on each side.
 */
export function rollAt([right, down, forward]: Axes, [x, y, z]: Axes): number {
  return Math.atan2((forward * x) / z - right, (forward * y) / z - down);
}

/** What is right and down on something that stands upright, in the picture of a phone that is rolled so far. */
export const uprightAxes = (roll: number): { right: [x: number, y: number]; down: [x: number, y: number] } => ({ right: [Math.cos(roll), -Math.sin(roll)], down: [Math.sin(roll), Math.cos(roll)] });

/** With less than this share of gravity along the screen, the camera looks nearly straight down, and up in the picture could be anywhere. It is the sine of 12 degrees. */
const LEANS = 0.2;

/** By how much to turn a picture clockwise so that it is upright, but for less than an eighth. */
export function quarterOf(up?: Axes): Turned {
  if (!up || Math.hypot(up[0], up[1]) < LEANS) return 0;
  return ((Math.round((rollAt(up, [0, 0, 1]) * 2) / Math.PI) * 90 + 360) % 360) as Turned;
}

/** Focal length of a phone's video, as a share of the longer side. */
export const LENS = 0.78;

/** Degrees between two ways of holding the phone. */
export function turnBetween(a: Quaternion, b: Quaternion): number {
  const dot = Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]);
  return (2 * Math.acos(Math.min(1, dot))) / RADIANS;
}

/**
 * Call directly from a tap, before waiting for anything: iOS shows its question
 * only then. Scanning works without it, so a refusal is not an error.
 */
export async function askForMotion(): Promise<void> {
  const event = globalThis.DeviceOrientationEvent as { requestPermission?: () => Promise<string> } | undefined;
  await event?.requestPermission?.().catch(() => {});
}

export class MotionSensor {
  /** How the phone is turned now, or undefined when it cannot or may not say. */
  latest: Quaternion | undefined;

  constructor() {
    addEventListener('deviceorientation', this.update);
  }

  stop(): void {
    removeEventListener('deviceorientation', this.update);
  }

  private readonly update = ({ alpha, beta, gamma }: DeviceOrientationEvent) => {
    if (alpha != null && beta != null && gamma != null) this.latest = orientationToQuaternion(alpha, beta, gamma);
  };
}
