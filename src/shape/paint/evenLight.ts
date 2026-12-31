// Takes the light of the room out of the colours. With a yellow lamp on one side
// and the person's shadow on the other, a white thing came out half yellow and
// half blue. Light changes gently as a surface curves. What a thing is painted
// with changes at sharp borders, or on flat parts, where all is lit alike. So
// only neighbours that face slightly different ways say something about light.

import type { Paint } from './paint';
import type { Points } from '../surface/surface';

/** How far apart neighbours are looked for, and how near or far they may then be, in steps. */
const REACH = 12;
const NEAREST = 2;
const FARTHEST = 21;
/** The sharpest bend that counts, as its radius in steps. Where it is sharper, at an edge, the colours of its two sides run into each other. */
const SHARPEST = 25;
/** Points that are compared with a neighbour. */
const SAMPLES = 60_000;
/** With fewer pairs than this nothing can be told. */
const FEWEST = 500;
/** Differences larger than this are more likely paint than light. */
const PAINT = 0.06;
/** With less than this of red, green or blue, a trace of another colour looks like a great change of light. */
const TOO_DARK = 0.12;
/** Added before taking logarithms, so that black stays finite. */
const DARK = 0.03;
/** Light by direction: the three axes, and how they go together. */
const TERMS = 8;
const ROUNDS = 12;
/** Keeps the light at none where little of the surface speaks for any. The few white parts of a cube must not decide for all of it. */
const HOLD = 1e-4;
/** Most that is taken away or added, as a logarithm. */
const MOST = 0.5;
/** The object gets the brightness of this part of it, sorted by light: near the lit side, but not a highlight. */
const LIT = 0.7;

/** Changes the colours of `paint`. `step` is the distance between neighbouring points. */
export function evenLight(points: Points, { colour, filmed }: Paint, step: number): (points: Points, paint: Paint) => void {
  const pairs = neighbours(points, colour, filmed, step);
  if (pairs.count < FEWEST) return () => {};
  const light = fitLight(pairs);
  const shades = new Float32Array(points.count * 3);
  const terms = new Float64Array(TERMS);
  const middle = [0, 0, 0];
  const bright: number[] = [];
  let seen = 0;
  for (let i = 0; i < points.count; i++) {
    if (!filmed[i]) continue;
    termsOf(points.facing, i, terms);
    for (let k = 0; k < 3; k++) {
      let sum = 0;
      for (let c = 0; c < TERMS; c++) sum += terms[c] * light[k][c];
      shades[i * 3 + k] = sum;
      middle[k] += sum;
    }
    seen++;
  }
  for (let k = 0; k < 3; k++) middle[k] /= seen;
  const base = (middle[0] + middle[1] + middle[2]) / 3;
  const brightness = (i: number) => (shades[i * 3] + shades[i * 3 + 1] + shades[i * 3 + 2]) / 3 - base;
  for (let i = 0; i < points.count; i += 7) if (filmed[i]) bright.push(brightness(i));
  const lit = bright.sort((a, b) => a - b)[Math.floor((bright.length - 1) * LIT)];
  // The tint goes to the average one, the brightness to that of the lit side.
  const even = ({ count, facing }: Points, { colour, filmed }: Paint) => {
    for (let i = 0; i < count; i++) {
      if (!filmed[i]) continue;
      termsOf(facing, i, terms);
      for (let k = 0; k < 3; k++) {
        let shade = 0;
        for (let c = 0; c < TERMS; c++) shade += terms[c] * light[k][c];
        const change = Math.max(-MOST, Math.min(MOST, middle[k] + lit - shade));
        colour[i * 3 + k] = Math.max(0, Math.min(1, (colour[i * 3 + k] + DARK) * Math.exp(change) - DARK));
      }
    }
  };
  even(points, { colour, filmed });
  return even;
}

/** Differences between neighbours: in how they face, as terms, and in the logarithm of their colours. */
interface Pairs {
  count: number;
  /** Points that were tried, whether or not they could be used. */
  tried: number;
  terms: Float32Array;
  logs: Float32Array;
}

function neighbours({ count, at, facing }: Points, colour: Float32Array, filmed: Uint8Array, step: number): Pairs {
  const cell = step * REACH;
  const place = (i: number, k: number) => Math.floor(at[i * 3 + k] / cell);
  const name = (x: number, y: number, z: number) => ((x + 512) * 1024 + y + 512) * 1024 + z + 512;
  const cells = new Map<number, number[]>();
  for (let i = 0; i < count; i += 2) {
    if (!filmed[i]) continue;
    const key = name(place(i, 0), place(i, 1), place(i, 2));
    const there = cells.get(key);
    if (there) there.push(i);
    else cells.set(key, [i]);
  }
  const every = Math.max(1, Math.floor(count / SAMPLES));
  const most = Math.ceil(count / every);
  const pairs: Pairs = { count: 0, tried: most, terms: new Float32Array(most * TERMS), logs: new Float32Array(most * 3) };
  const a = new Float64Array(TERMS);
  const b = new Float64Array(TERMS);
  const random = dice();
  const aside = () => Math.floor(random() * 3) - 1;
  for (let i = 0; i < count; i += every) {
    if (!filmed[i]) continue;
    const there = cells.get(name(place(i, 0) + aside(), place(i, 1) + aside(), place(i, 2) + aside()));
    if (!there) continue;
    const j = there[Math.floor(random() * there.length)];
    const apart = Math.hypot(at[i * 3] - at[j * 3], at[i * 3 + 1] - at[j * 3 + 1], at[i * 3 + 2] - at[j * 3 + 2]) / step;
    if (apart < NEAREST || apart > FARTHEST) continue;
    const alike = facing[i * 3] * facing[j * 3] + facing[i * 3 + 1] * facing[j * 3 + 1] + facing[i * 3 + 2] * facing[j * 3 + 2];
    if (alike < Math.cos(apart / SHARPEST)) continue;
    if (Math.min(colour[i * 3], colour[i * 3 + 1], colour[i * 3 + 2], colour[j * 3], colour[j * 3 + 1], colour[j * 3 + 2]) < TOO_DARK) continue;
    termsOf(facing, i, a);
    termsOf(facing, j, b);
    const n = pairs.count++;
    for (let c = 0; c < TERMS; c++) pairs.terms[n * TERMS + c] = a[c] - b[c];
    for (let k = 0; k < 3; k++) pairs.logs[n * 3 + k] = Math.log((colour[i * 3 + k] + DARK) / (colour[j * 3 + k] + DARK));
  }
  return pairs;
}

/** The same numbers every time, so that a scan gives the same object again. */
function dice(): () => number {
  let state = 1;
  return () => (state = (state * 48271) % 2147483647) / 2147483647;
}

function termsOf(facing: Float32Array, i: number, out: Float64Array): void {
  const x = facing[i * 3];
  const y = facing[i * 3 + 1];
  const z = facing[i * 3 + 2];
  out[0] = x;
  out[1] = y;
  out[2] = z;
  out[3] = x * y;
  out[4] = y * z;
  out[5] = x * z;
  out[6] = (x * x - y * y) / 2;
  out[7] = (3 * z * z - 1) / 2;
}

/** For red, green and blue, how much light comes with each term. Pairs that differ by more than light can explain count less every round. */
function fitLight({ count, tried, terms, logs }: Pairs): Float64Array<ArrayBuffer>[] {
  let light = [0, 1, 2].map(() => new Float64Array(TERMS));
  const off = [0, 0, 0];
  for (let round = 0; round < ROUNDS; round++) {
    const square = new Float64Array(TERMS * TERMS);
    const right = [0, 1, 2].map(() => new Float64Array(TERMS));
    for (let n = 0; n < count; n++) {
      const t = n * TERMS;
      let odd = 0;
      for (let k = 0; k < 3; k++) {
        off[k] = logs[n * 3 + k];
        for (let c = 0; c < TERMS; c++) off[k] -= terms[t + c] * light[k][c];
        odd += off[k] * off[k];
      }
      const w = 1 / (1 + odd / (PAINT * PAINT)) ** 2;
      for (let c = 0; c < TERMS; c++) {
        const v = w * terms[t + c];
        for (let d = 0; d < TERMS; d++) square[c * TERMS + d] += v * terms[t + d];
        for (let k = 0; k < 3; k++) right[k][c] += v * logs[n * 3 + k];
      }
    }
    for (let c = 0; c < TERMS; c++) square[c * TERMS + c] += tried * HOLD;
    light = right.map((side) => solve(square.slice(), side));
  }
  return light;
}

/** Solves a small symmetric system. `square` is used up. */
function solve(square: Float64Array, right: Float64Array<ArrayBuffer>): Float64Array<ArrayBuffer> {
  const n = right.length;
  for (let i = 0; i < n; i++) {
    for (let r = 0; r < n; r++) {
      if (r === i) continue;
      const share = square[r * n + i] / square[i * n + i];
      for (let c = i; c < n; c++) square[r * n + c] -= share * square[i * n + c];
      right[r] -= share * right[i];
    }
  }
  return right.map((v, i) => v / square[i * n + i]);
}
