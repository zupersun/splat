import { describe, expect, it } from 'vitest';
import { ring, shoot } from '../testBox';
import { lineUpOutlines } from './touching';
import { chain, degreesApart, length, move, normalize, STILL, turnAround, type Motion, type Vec3 } from '../vec';

const HALF: Vec3 = [0.5, 0.3, 0.2];
const MIDDLE = { centre: [0, 0, 0] as Vec3, reach: 0.65, up: [0, 1, 0] as Vec3 };
const cameras = (from: number) => ring(10, 1.3, from, from + 324);
const off = (axis: Vec3, degrees: number, t: Vec3): Motion => ({ R: turnAround(normalize(axis), (degrees * Math.PI) / 180), t });

/** Pictures by cameras that are really where `cameras` says, but are thought to be somewhere else. */
const pictures = (from: number, thought: Motion) => cameras(from).map((camera, i) => shoot(HALF, camera, chain(camera, thought), i));
const left = (thought: Motion, found: Motion) => {
  const now = chain(thought, found);
  return { degrees: degreesApart(now.R, STILL.R), apart: length(move(now, MIDDLE.centre)) / MIDDLE.reach };
};

describe('lineUpOutlines', () => {
  it('finds back positions that were joined several degrees off', () => {
    const [a, b] = [off([0.6, 0.2, 0.8], 5, [0.03, -0.02, 0.02]), off([-1, 0.5, 0.3], 4, [-0.02, 0.01, 0.03])];
    const { motions } = lineUpOutlines([pictures(0, STILL), pictures(17, a), pictures(25, b)], MIDDLE);
    expect(motions[0]).toEqual(STILL);
    for (const [thought, found] of [[a, motions[1]], [b, motions[2]]]) {
      expect(left(thought, found).degrees).toBeLessThan(0.3);
      expect(left(thought, found).apart).toBeLessThan(0.004);
    }
  });

  it('leaves a right join alone', () => {
    const { motions } = lineUpOutlines([pictures(0, STILL), pictures(17, STILL)], MIDDLE);
    expect(left(STILL, motions[1]).degrees).toBeLessThan(0.3);
    expect(left(STILL, motions[1]).apart).toBeLessThan(0.004);
  });

  it('is not misled by outlines that are cut off by the edge of the picture', () => {
    const thought = off([0, 1, 0], 3, [0.02, 0, 0]);
    const cut = pictures(17, thought).map((shot, i) => {
      if (i % 2) return shot;
      const right = Math.round((shot.box.left + shot.box.right) / 2);
      const rgba = shot.rgba.slice();
      for (let q = 0; q < shot.size ** 2; q++) if (q % shot.size >= right) rgba[q * 4 + 3] = 128;
      return { ...shot, rgba, edge: { ...shot.edge, right } };
    });
    const { motions } = lineUpOutlines([pictures(0, STILL), cut], MIDDLE);
    expect(left(thought, motions[1]).degrees).toBeLessThan(0.4);
    expect(left(thought, motions[1]).apart).toBeLessThan(0.006);
  });

  it('stays put when no outline can be used', () => {
    const empty = pictures(0, STILL).map((shot) => ({ ...shot, rgba: new Uint8ClampedArray(shot.rgba.length) }));
    expect(lineUpOutlines([empty, empty], MIDDLE).motions).toEqual([STILL, STILL]);
  });
});
