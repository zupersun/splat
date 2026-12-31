import { describe, expect, it } from 'vitest';
import type { Gathered, PlacedGroup } from './byPrint';
import { toldByPrint } from '../joining/join';
import { positionsOf, standsInRoom } from './turned';
import { chain, degreesApart, move, STILL, turnAround, type Motion, type Vec3 } from '../vec';

const about = (angle: number): Motion => ({ R: turnAround([0, 1, 0], angle), t: [0, 0, 0] });
const numbers = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => from + i);
const group = (from: number, to: number, angle: number, loose = 0.3): PlacedGroup => ({ views: numbers(from, to), motion: about(angle), loose });
const taken = (count: number, hands: number[] = []) => numbers(0, count).map((picture) => ({ picture, camera: { R: STILL.R, t: [picture, 0, 3] } as Motion, hand: hands.includes(picture) }));
/** `sides` says from which angle a picture looks at the object. The others look from the front. */
const bunch = (...groups: PlacedGroup[]): Gathered => bunchFrom({}, ...groups);
const bunchFrom = (sides: Record<number, number>, ...groups: PlacedGroup[]): Gathered => ({ groups, inRoom: true, likely: [], from: (i) => [Math.sin(sides[i] ?? 0), 0, Math.cos(sides[i] ?? 0)], shared: (i, j) => (Math.abs(i - j) < 4 ? 10 : 0) });

describe('positionsOf', () => {
  it('uses small groups and single pictures, with the camera where the object saw it', () => {
    const { positions, cameras } = positionsOf([bunch(group(0, 6, 0), group(6, 8, 0.4), group(8, 9, 0.5))], taken(9));
    expect(positions).toEqual([numbers(0, 9)]);
    const at: Vec3 = [0.2, 0.1, 0.3];
    expect(move(cameras[7], at)).toEqual(move(chain(taken(9)[7].camera, about(0.4)), at));
  });

  it('keeps large groups apart, and knows how they go together', () => {
    const { positions, turned } = positionsOf([bunch(group(0, 6, 0), group(6, 12, 1.2))], taken(12));
    expect(positions).toEqual([numbers(0, 6), numbers(6, 12)]);
    expect(degreesApart(toldByPrint({ turned: turned[0] }, { turned: turned[1] })!.R, about(-1.2).R)).toBeLessThan(0.01);
    expect(toldByPrint({ turned: turned[0] }, { turned: { ...turned[1], bunch: 7 } })).toBeNull();
  });

  it('passes on with which others a bunch probably goes', () => {
    const [a, b] = [bunch(group(0, 6, 0)), bunch(group(6, 12, 1.2))];
    const { turned } = positionsOf([a, { ...b, likely: [{ other: 0, motion: about(0.7), matching: 60 }] }], taken(12));
    expect(turned.map(({ likely }) => likely)).toEqual([[], [{ bunch: 0, motion: about(0.7), matching: 60 }]]);
  });

  it('says which positions were only put together from pieces', () => {
    const small = numbers(0, 3).map((n) => group(20 + n * 2, 22 + n * 2, n * 0.4));
    expect(positionsOf([bunch(group(0, 6, 0)), bunch(...small)], taken(26)).turned.map(({ pieced }) => pieced)).toEqual([false, true]);
  });

  it('leaves out pictures with a hand, those that little holds in place, and what is too small', () => {
    const { positions } = positionsOf([bunch(group(0, 6, 0), group(6, 8, 0.4), group(8, 10, 0.5, 5)), bunch(group(10, 13, 0))], taken(13, [7]));
    expect(positions).toEqual([numbers(0, 7)]);
  });

  it('uses pictures that are held in place a little less well only for a side that nothing else shows', () => {
    const used = (side: number, loose: number) => positionsOf([bunchFrom({ 6: side }, group(0, 6, 0), group(6, 7, 0.4, loose))], taken(7)).positions[0].includes(6);
    expect(used(0.8, 1.1)).toBe(true);
    expect(used(0.1, 1.1)).toBe(false);
    expect(used(0.8, 1.8)).toBe(false);
  });
});

describe('standsInRoom', () => {
  const [focal, width, height] = [400, 200, 200];
  const room = numbers(0, 200).map((i): Vec3 => [((i % 20) - 10) / 20, Math.floor(i / 20) / 10 - 0.2, 3.3]);
  const spots = numbers(0, 40).map((i): Vec3 => [((i % 8) - 4) / 12, (Math.floor(i / 8) - 2) / 12, 3]);
  const mask = new Uint8Array(width * height).map((_, q) => (Math.abs((q % width) - 100) < 50 && Math.abs(Math.floor(q / width) - 100) < 40 ? 255 : 0));
  const cameras = [0, 0.05, 0.1].map((x): Motion => ({ R: STILL.R, t: [-x, 0, 0] }));
  const views = (lay: Motion[]) =>
    cameras.map((camera, i) => {
      const rays = spots.map((at) => { const [x, y, z] = move(chain(camera, lay[i]), at); return [x / z, y / z, 1] as Vec3; });
      return { camera, rays, outline: { mask, width, height } } as never;
    });
  const matches = () => spots.map((_, k) => ({ a: k, b: k }));

  it('believes what is as far away as the table around it', () => {
    expect(standsInRoom({ views: views([STILL, STILL, STILL]), matches, focal, width }, [0, 1, 2], room)).toBe(true);
  });

  it('does not believe that an object lay still when it moved a little between pictures', () => {
    const slid = [0, 0.03, 0.06].map((x): Motion => ({ R: STILL.R, t: [-x, 0, 0] }));
    expect(standsInRoom({ views: views(slid), matches, focal, width }, [0, 1, 2], room)).toBe(false);
  });
});
