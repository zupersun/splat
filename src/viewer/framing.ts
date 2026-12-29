// Where things are in the studio. The object is scaled to a radius of 1 around the
// origin, so none of this depends on how big the scan or the file is.

import { Quaternion, Vector3 } from 'three';
import type { Bounds } from './bounds';

/** Far enough to look like a product photo, close enough that depth shows when it turns. */
export const DISTANCE = 5;
/** Below the object at any angle, with a gap, so it reads as floating. */
export const FLOOR = 1.2;
/** The view is centred a little under the object, to leave room for its shadow. */
export const AIM_BELOW = 0.14;

/** Distance compared to the starting view. The nearest still stays outside the object. */
export const ZOOM_MIN = 0.36;
export const ZOOM_MAX = 1.8;

const HALF_WIDTH = 1.06;
const HALF_HEIGHT = 1.28;

const DEFAULT_ELEVATION = 0.32;
const LOWEST = 0.14;
const HIGHEST = 0.6;

export const clampZoom = (zoom: number) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom));

const slope = (radius: number) => radius / Math.sqrt(DISTANCE * DISTANCE - radius * radius);

/** The same, when the object has only this share of the height for itself, and no shadow. */
export const halfHeightIn = (share: number, aspect: number): number => Math.max(slope(HALF_WIDTH) / share, slope(HALF_WIDTH) / aspect);

/** Half the height of the view, one unit from the eye. On a tall screen the width runs out first. */
export function halfHeight(aspect: number): number {
  return Math.max(slope(HALF_HEIGHT), slope(HALF_WIDTH) / aspect);
}

/**
 * How much more than usual a picture shows, so that all of the object is in it. The view
 * on the screen is fitted to the bulk of the object, and lets a straw stick out.
 */
export const FITS = [1, 1.2, 1.4, 1.7];
/** Share of splats that may be outside, which are strays. */
const OUTSIDE = 0.001;
/** Left free at the edge of a picture. */
const EDGE = 0.04;

/** Which of these an object needs, from splat centres packed as x, y, z. */
export function fitOf(centers: Float32Array, { center, radius }: Bounds): number {
  const reaches = new Float32Array(centers.length / 3);
  for (let i = 0; i < reaches.length; i++) reaches[i] = Math.hypot(centers[i * 3] - center[0], centers[i * 3 + 1] - center[1], centers[i * 3 + 2] - center[2]) / radius;
  const reach = Math.min(reaches.sort()[Math.floor((reaches.length - 1) * (1 - OUTSIDE))] + AIM_BELOW, DISTANCE / 2);
  const needed = reach / Math.sqrt(DISTANCE * DISTANCE - reach * reach) / (1 - EDGE) / halfHeight(1);
  const step = FITS.findIndex((fit) => fit >= needed);
  return step < 0 ? FITS.length - 1 : step;
}

export interface StartingPose {
  orientation: Quaternion;
  /** How far above the object the viewer looks from, in radians. */
  elevation: number;
}

/**
 * Turns the side that was scanned first to the front. The object stays upright and the
 * viewer moves up instead, because a tipped object would wobble during its idle turn.
 */
export function startingPose(start?: ArrayLike<number>): StartingPose {
  const [x, y, z] = start ? Array.from(start) : [0, 0, 0];
  const size = Math.hypot(x, y, z);
  if (!(size > 0)) return { orientation: new Quaternion(), elevation: DEFAULT_ELEVATION };
  return {
    orientation: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -Math.atan2(x, z)),
    elevation: Math.min(HIGHEST, Math.max(LOWEST, Math.asin(y / size))),
  };
}
