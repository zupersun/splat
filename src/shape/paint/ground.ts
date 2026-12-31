// What an object stands on lights it from below with its own colour: on a wooden
// desk the upright sides of a white cube are filmed yellow, while its top is
// nearly white. The phone's white balance can't help, because the light
// differs from side to side. But every picture shows the ground around the object,
// so how much light of which colour it sends to a side can be worked out.

import type { View } from '../shot';
import { dot, transpose, turn, type Vec3 } from '../vec';

/** Outline values up to here are surely beside the object. */
const BESIDE = 4;
/** One in so many pixels is enough. With fewer of them than this nothing can be told. */
const EVERY = 7;
const FEWEST = 200;
/** The light that comes from elsewhere to an upright side, as a share of what a picture can show. Measured on white objects on four desks. */
const ELSEWHERE = 0.07;
/** What each colour adds to brightness. */
const RED = 0.3;
const GREEN = 0.6;
const BLUE = 0.1;
/** Pictures hold about this power of the light. */
const CURVE = 1 / 2.2;
/** So much of that is taken away. All of it left white things a little green, and slightly warm looks more natural than slightly cold. */
const SHARE = 0.75;
/** Most that is taken away or added, as a logarithm. */
const MOST = 0.5;
/** Up as a phone sees it that is held as most people film: 40 degrees downwards. For phones without a motion sensor. */
export const USUAL_UP: Vec3 = [0, -0.77, -0.64];

/** The six main directions, as in the light of paint.ts: x, -x, y, -y, z, -z. */
const SIDES: Vec3[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

/**
 * What to add to the logarithm of a picture's red, green and blue on each of the six sides, so that
 * the ground's colour goes and the brightness stays. `up` is as the camera saw it.
 */
export function withoutGround(view: View, up: Vec3 = USUAL_UP): Float32Array {
  const out = new Float32Array(SIDES.length * 3);
  const ground = groundIn(view);
  if (!ground) return out;
  const above = turn(transpose(view.camera.R), up);
  SIDES.forEach((side, s) => {
    const faces = (1 - dot(side, above)) / 2;
    const change = ground.map((light) => -Math.log(ELSEWHERE + faces * light) * CURVE * SHARE);
    const middle = RED * change[0] + GREEN * change[1] + BLUE * change[2];
    change.forEach((v, k) => { out[s * 3 + k] = Math.max(-MOST, Math.min(MOST, v - middle)); });
  });
  return out;
}

/** The average light that comes from around the object, from 0 to 1, or null when hardly any of that is in the picture. */
function groundIn({ size, rgb, outline }: View): Vec3 | null {
  const sum: Vec3 = [0, 0, 0];
  let count = 0;
  for (let q = 0; q < size * size; q += EVERY) {
    if (outline[q] > BESIDE) continue;
    for (let k = 0; k < 3; k++) sum[k] += (rgb[q * 3 + k] / 255) ** (1 / CURVE);
    count++;
  }
  return count < FEWEST ? null : [sum[0] / count, sum[1] / count, sum[2] / count];
}
