import { describe, expect, it } from 'vitest';
import { lineUpDetails } from './details';
import type { ObjectFeatures } from '../cameras/features';
import type { Shot } from '../shot';
import { ring } from '../testBox';
import { chain, degreesApart, dice, length, move, normalize, STILL, subtract, turnAround, undo, type Motion, type Vec3 } from '../vec';

const MIDDLE = { centre: [0, 0, 0] as Vec3, reach: 0.6, up: [0, 1, 0] as Vec3 };
/** How a badly joined position is off. */
const OFF: Motion = { R: turnAround(normalize([1, 2, -1]), (2 * Math.PI) / 180), t: [0.015, -0.01, 0.012] };

const distanceBetween = (a: Motion, b: Motion, { centre, reach }: typeof MIDDLE) => ({ degrees: degreesApart(a.R, b.R), apart: length(subtract(move(a, centre), move(b, centre))) / reach });
const nothing = (positions: number) => new Float64Array(((positions - 1) * 6) ** 2);

/** As with a can: the outlines are sure of everything but the turn around its axis, the first way to move. */
function allButTheTurn(): Float64Array {
  const sure = nothing(2);
  // This ball has far more details than real objects, so the outlines have to be surer than real ones too.
  for (let a = 1; a < 6; a++) sure[a * 6 + a] = 1e5;
  return sure;
}

const looks = dice(3);
/** Spots on a ball, each with a look of its own. */
const SPOTS = Array.from({ length: 400 }, () => ({
  at: normalize([looks() - 0.5, looks() - 0.5, looks() - 0.5]).map((v) => v * 0.5) as Vec3,
  look: Uint8Array.from({ length: 128 }, () => looks() * 90),
}));

/** Pictures by cameras that are really where `cameras` says, but are thought to be somewhere else. `mixedUp` gives every spot the look of another. */
function pictures(cameras: Motion[], thought: Motion, mixedUp = false): Shot[] {
  return cameras.map((camera, picture) => {
    const seen = SPOTS.map((spot, i) => ({ ray: move(camera, spot.at), near: move(camera, [0, 0, 0])[2], look: SPOTS[mixedUp ? (i * 7 + 13) % SPOTS.length : i].look })).filter(({ ray, near }) => ray[2] < near - 0.1);
    const n = seen.length;
    const look = new Uint8Array(n * 128);
    seen.forEach((s, i) => look.set(s.look, i * 128));
    const none = new Float32Array(n);
    const features: ObjectFeatures = { n, x: none, y: none, scale: none, angle: none, look, tint: new Float32Array(n * 3) };
    const rays = seen.map(({ ray: [x, y, z] }): Vec3 => [x / z, y / z, 1]);
    return { picture, features, rays, camera: { ...chain(camera, thought), f: 400, cx: 200, cy: 200 } } as Shot;
  });
}

const cameras = (from: number) => ring(12, 1.6, from, from + 330);

describe('lineUpDetails', () => {
  it('lines positions up by the details that several of them show', () => {
    const positions = [pictures(cameras(0), STILL), pictures(cameras(12), OFF), pictures(cameras(20), undo(OFF))];
    const [first, second, third] = lineUpDetails(positions, MIDDLE, nothing(3));
    expect(first).toEqual(STILL);
    for (const [found, thought] of [[second, OFF], [third, undo(OFF)]]) {
      const { degrees, apart } = distanceBetween(chain(thought, found), STILL, MIDDLE);
      expect(degrees).toBeLessThan(0.1);
      expect(apart).toBeLessThan(0.002);
    }
  });

  it('hardly moves when what looks alike is not the same spot', () => {
    const [, found] = lineUpDetails([pictures(cameras(0), STILL), pictures(cameras(12), STILL, true)], MIDDLE, allButTheTurn());
    const { degrees, apart } = distanceBetween(found, STILL, MIDDLE);
    expect(degrees).toBeLessThan(1);
    expect(apart).toBeLessThan(0.01);
  });

  it('stays put when nothing looks alike', () => {
    const plain = pictures(cameras(0), STILL).map((shot) => ({ ...shot, rays: [], features: { ...shot.features, n: 0 } }));
    expect(lineUpDetails([plain, plain, plain], MIDDLE, nothing(3))).toEqual([STILL, STILL, STILL]);
  });

  it('only settles what the outlines left open', () => {
    const thought: Motion = { R: turnAround([0, 1, 0], (5 * Math.PI) / 180), t: [0.03, 0, 0] };
    const [, found] = lineUpDetails([pictures(cameras(0), STILL), pictures(cameras(12), thought)], MIDDLE, allButTheTurn());
    const { degrees, apart } = distanceBetween(found, STILL, MIDDLE);
    expect(degrees).toBeGreaterThan(4);
    expect(degrees).toBeLessThan(6);
    expect(apart).toBeLessThan(0.005);
  });
});
