import { describe, expect, it } from 'vitest';
import { lineUpPaint, type Skin } from './byPaint';
import { paint } from '../paint/paint';
import { viewOf, type Shot } from '../shot';
import type { Points } from '../surface/surface';
import { ring, shoot } from '../testBox';
import { chain, degreesApart, dice, length, move, normalize, STILL, turn, turnAround, undo, type Motion, type Vec3 } from '../vec';

const HALF: Vec3 = [0.5, 0.3, 0.2];
const MIDDLE = { centre: [0, 0, 0] as Vec3, reach: 0.65, up: [0, 1, 0] as Vec3 };
const STEP = 0.02;
const OFF: Motion = { R: turnAround(normalize([0.5, 1, -0.4]), (1.5 * Math.PI) / 180), t: [0.012, -0.012, 0.01] };
const STILLS = [STILL, STILL];

/** Points all over the box. */
function surface(): Points {
  const [at, facing]: [number[], number[]] = [[], []];
  for (let axis = 0; axis < 3; axis++) {
    const [u, v] = [(axis + 1) % 3, (axis + 2) % 3];
    for (const side of [-1, 1]) {
      for (let a = STEP / 2 - HALF[u]; a < HALF[u]; a += STEP) {
        for (let b = STEP / 2 - HALF[v]; b < HALF[v]; b += STEP) {
          const [p, n] = [[0, 0, 0], [0, 0, 0]];
          [p[axis], p[u], p[v], n[axis]] = [side * HALF[axis], a, b, side];
          at.push(...p);
          facing.push(...n);
        }
      }
    }
  }
  return { count: at.length / 3, at: Float32Array.from(at), facing: Float32Array.from(facing) };
}

/** Pictures by cameras that are really where `ring` says, but are thought to be somewhere else, and the box as it was painted from them. */
function position(from: number, thought: Motion, { light = [1, 1, 1], plain = false, noise = 0 } = {}): { shots: Shot[]; skin: Skin } {
  const grain = dice(from + 1);
  const shots = ring(10, 1.3, from, from + 324).map((camera, i) => {
    const shot = shoot(HALF, camera, chain(camera, thought), i);
    const rgba = shot.rgba.map((v, q) => (q % 4 === 3 ? v : (plain ? 180 : v) * light[q % 4] + noise * (grain() - 0.5)));
    return { ...shot, rgba };
  });
  const box = surface();
  const back = undo(thought);
  for (let i = 0; i < box.count * 3; i += 3) {
    box.at.set(move(back, Array.from(box.at.subarray(i, i + 3)) as Vec3), i);
    box.facing.set(turn(back.R, Array.from(box.facing.subarray(i, i + 3)) as Vec3), i);
  }
  return { shots, skin: { points: box, paint: paint(box, shots.map((shot) => viewOf(shot, 160)), STEP) } };
}
function left(thought: Motion, found: Motion) {
  const now = chain(thought, found);
  return { degrees: degreesApart(now.R, STILL.R), apart: length(move(now, MIDDLE.centre)) / MIDDLE.reach };
}
/** Outlines that are this sure of where they put the second position. */
const sureBy = (much: number) => Float64Array.from({ length: 36 }, (_, i) => (i % 7 ? 0 : much));
const lineUp = (a: ReturnType<typeof position>, b: ReturnType<typeof position>, sure: Float64Array, ragged: number) =>
  lineUpPaint([a.shots, b.shots], [a.skin, b.skin], STILLS, MIDDLE, sure, ragged);

describe('lineUpPaint', () => {
  it('brings the paint of two positions together that ragged outlines put a little off', () => {
    const [first, second] = lineUp(position(0, STILL), position(17, OFF), sureBy(100), 0.015);
    expect(first).toEqual(STILL);
    expect(left(OFF, STILL).degrees).toBeCloseTo(1.5);
    expect(left(OFF, second).degrees).toBeLessThan(0.5);
    expect(left(OFF, second).apart).toBeLessThan(0.006);
  });

  it('is not misled by other light', () => {
    const [, second] = lineUp(position(0, STILL), position(17, OFF, { light: [0.7, 0.6, 0.45] }), sureBy(100), 0.015);
    expect(left(OFF, second).degrees).toBeLessThan(0.5);
    expect(left(OFF, second).apart).toBeLessThan(0.006);
  });

  it('leaves a right join alone', () => {
    const [, second] = lineUp(position(0, STILL), position(17, STILL), sureBy(100), 0.002);
    expect(left(STILL, second).degrees).toBeLessThan(0.1);
    expect(left(STILL, second).apart).toBeLessThan(0.002);
  });

  it('gives way to outlines that agree with each other', () => {
    const [, loose] = lineUp(position(0, STILL), position(17, OFF), sureBy(100), 0.015);
    const [, tight] = lineUp(position(0, STILL), position(17, OFF), sureBy(100), 0.0045);
    expect(left(OFF, tight).degrees).toBeGreaterThan(left(OFF, loose).degrees + 0.5);
  });

  it('stays put when there is nothing to go by', () => {
    const [, second] = lineUp(position(0, STILL, { plain: true }), position(17, OFF, { plain: true }), sureBy(100), 0.015);
    expect(left(STILL, second).degrees).toBeLessThan(0.05);
    expect(left(STILL, second).apart).toBeLessThan(0.001);
  });

  it('moves nothing at all when the outlines are clean', () => {
    expect(lineUp(position(0, STILL), position(17, OFF), sureBy(100), 0.003)).toEqual(STILLS);
  });

  it('moves nothing at all unless the paint clearly fits better afterwards', () => {
    const noisy = { noise: 25 };
    expect(lineUp(position(0, STILL, noisy), position(17, STILL, noisy), sureBy(100), 0.015)).toEqual(STILLS);
    expect(lineUp(position(0, STILL, noisy), position(17, OFF, noisy), sureBy(100), 0.015)).not.toEqual(STILLS);
  });

  it('gives the same answer every time', () => {
    const again = () => lineUp(position(0, STILL), position(17, OFF), sureBy(100), 0.015);
    expect(again()).toEqual(again());
  });
});
