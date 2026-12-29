import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { AIM_BELOW, clampZoom, DISTANCE, fitOf, FLOOR, halfHeight, halfHeightIn, startingPose, ZOOM_MAX, ZOOM_MIN } from './framing';

describe('framing', () => {
  it.each([
    ['portrait phone', 414 / 896],
    ['landscape phone', 896 / 414],
    ['square', 1],
  ])('fits the object and the spot below it on a %s', (_, aspect) => {
    const camera = new PerspectiveCamera((2 * Math.atan(halfHeight(aspect)) * 180) / Math.PI, aspect, 0.01, 100);
    camera.position.set(0, -AIM_BELOW, DISTANCE);
    camera.updateMatrixWorld();
    for (let a = 0; a < Math.PI * 2; a += 0.1) {
      const edge = new Vector3(Math.cos(a), Math.sin(a), 0).project(camera);
      expect(Math.abs(edge.x)).toBeLessThan(0.95);
      expect(Math.abs(edge.y)).toBeLessThan(0.95);
    }
    expect(new Vector3(0, -FLOOR, 0).project(camera).y).toBeGreaterThan(-1);
  });

  it('keeps zoom outside the object and within sight', () => {
    expect(clampZoom(0)).toBe(ZOOM_MIN);
    expect(clampZoom(99)).toBe(ZOOM_MAX);
    expect(clampZoom(1)).toBe(1);
    expect(DISTANCE * ZOOM_MIN).toBeGreaterThan(1);
  });
});

describe('startingPose', () => {
  const facing = (q: Quaternion, v: [number, number, number]) => new Vector3(...v).applyQuaternion(q);

  it('turns the first scanned side to the front and keeps the object upright', () => {
    const { orientation } = startingPose([1, 0.3, 0]);
    const front = facing(orientation, [1, 0, 0]);
    expect(front.z).toBeCloseTo(1);
    expect(facing(orientation, [0, 1, 0]).y).toBeCloseTo(1);
  });

  it('looks from about the height of the scan, but never from below or straight above', () => {
    expect(startingPose([0, 0.4, 1]).elevation).toBeCloseTo(Math.atan(0.4));
    expect(startingPose([0, 9, 1]).elevation).toBeLessThan(0.7);
    expect(startingPose([0, -9, 1]).elevation).toBeGreaterThan(0);
  });

  it.each([[undefined], [[0, 0, 0]], [[NaN, 0, 1]]])('has a sensible view without a usable direction: %s', (start) => {
    const { orientation, elevation } = startingPose(start);
    expect(orientation.length()).toBeCloseTo(1);
    expect(elevation).toBeGreaterThan(0);
  });
});

it('shows more in a picture when a part sticks out, and not for a few strays', () => {
  const bounds = { center: [1, 0, 0] as [number, number, number], radius: 2 };
  const ball = Array.from({ length: 5000 }, (_, i) => [1 + 2 * Math.cos(i), 2 * Math.sin(i), 0]);
  const fit = (more: number[][]) => fitOf(new Float32Array([...ball, ...more].flat()), bounds);
  expect(fit([])).toBe(0);
  expect(fit([[900, 0, 0], [0, 900, 0]])).toBe(0);
  const straw = (length: number) => Array.from({ length: 100 }, (_, i) => [1, 2 + (i / 100) * length, 0]);
  expect(fit(straw(1))).toBe(2);
  expect(fit(straw(900))).toBe(3);
});

it('keeps the object inside the room that the logo and the words leave, on any screen', () => {
  for (const [aspect, share] of [[390 / 664, 0.68], [320 / 454, 0.56], [1440 / 900, 0.7]]) {
    const across = 1 / Math.sqrt(DISTANCE * DISTANCE - 1);
    const half = halfHeightIn(share, aspect);
    expect(across / half).toBeLessThan(share);
    expect(across / half).toBeLessThan(aspect);
  }
});
