// Reads the phone's own sense of how it is turned. The scan uses it to leave no
// gaps, and the build to catch camera positions that the solver got wrong.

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
