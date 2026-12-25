// The shape of the soft shadow under the object. It comes from how the splats are
// spread out, so it stretches and turns with the object at almost no cost per frame.

import { Matrix3, Matrix4, type Quaternion } from 'three';
import type { Bounds } from './bounds';

export interface Shadow {
  /** How far the shadow spreads over the floor, as variances. x is right, z towards the viewer. */
  xx: number;
  xz: number;
  zz: number;
  /** Roughly how far the object hangs down from its middle. */
  reach: number;
}

/** From spread to edge, for something filled evenly from side to side. */
const EDGE = Math.sqrt(3);

/** How the splats are spread around the middle, in units of the object's radius. */
export function spreadOf(centers: Float32Array, { center, radius }: Bounds): Matrix3 {
  let count = 0;
  let [xx, xy, xz, yy, yz, zz] = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i < centers.length; i += 3) {
    const x = (centers[i] - center[0]) / radius;
    const y = (centers[i + 1] - center[1]) / radius;
    const z = (centers[i + 2] - center[2]) / radius;
    if (x * x + y * y + z * z > 1.1) continue;
    count++;
    xx += x * x;
    xy += x * y;
    xz += x * z;
    yy += y * y;
    yz += y * z;
    zz += z * z;
  }
  return new Matrix3(xx, xy, xz, xy, yy, yz, xz, yz, zz).multiplyScalar(1 / Math.max(1, count));
}

export function shadowOf(spread: Matrix3, orientation: Quaternion): Shadow {
  const turn = new Matrix3().setFromMatrix4(new Matrix4().makeRotationFromQuaternion(orientation));
  const turned = turn.clone().multiply(spread).multiply(turn.transpose()).elements;
  return { xx: turned[0], xz: turned[2], zz: turned[8], reach: Math.sqrt(Math.max(0, turned[4])) * EDGE };
}
