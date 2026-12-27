import { describe, expect, it } from 'vitest';
import { shareOutside, stillHolds, type Measured } from './depth';
import type { View } from './shot';
import { ring } from './testBox';
import { chain, turnAround, undo, type Motion } from './vec';

const viewed = (camera: Motion): View => ({ size: 2, rgb: new Uint8Array(12), outline: new Uint8Array(4), camera: { ...camera, f: 2, cx: 1, cy: 1 } }) as unknown as View;
const views = ring(6, 1).map(viewed);
const pictures = [10, 12, 14, 16, 18, 20];
/** Picture 10 was compared with 12 and 20. The others stand for those that were measured as well. */
const before = (): Measured => new Map([10, 12, 14, 20].map((picture) => [picture, { map: { view: views[0], depth: new Float32Array(4), clear: new Float32Array(4), agree: new Uint8Array(4) }, beside: [1, 5].map((j) => ({ picture: pictures[j], step: chain(views[j].camera, undo(views[0].camera)) })) }]));

describe('a depth that was measured before', () => {
  it('holds when the object was laid anew as a whole, and other pictures came', () => {
    const laid: Motion = { R: turnAround([0, 1, 0], 2), t: [0.3, -1, 0.2] };
    const moved = views.map((view) => viewed(chain(view.camera, laid)));
    expect(stillHolds(before(), pictures, moved, 0, [1, 5])).toEqual([1, 5]);
    expect(stillHolds(before(), [7, ...pictures], [moved[3], ...moved], 1, [2, 6])).toEqual([2, 6]);
  });

  it('does not when a picture beside it moved, is gone, or was never there', () => {
    const moved = views.map((view, i) => (i === 5 ? viewed(chain(view.camera, { R: turnAround([0, 1, 0], 0.01), t: [0, 0, 0] })) : view));
    expect(stillHolds(before(), pictures, moved, 0, [1, 5])).toBeNull();
    expect(stillHolds(before(), pictures.slice(0, 5), views.slice(0, 5), 0, [1])).toBeNull();
    expect(stillHolds(before(), pictures, views, 1, [0])).toBeNull();
  });

  it('does not when there is more to compare it with by now, or a new picture is better', () => {
    expect(stillHolds(before(), pictures, views, 0, [1, 4])).toBeNull();
    expect(stillHolds(before(), pictures, views, 0, [1, 5, 2])).toBeNull();
  });
});

it('counts the depths that lie where the object cannot be', () => {
  const view = viewed({ R: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, 0, 0] });
  // One cube, from 1 to 2 along the camera's view.
  const grid = { side: 1, cell: 2, origin: [-1, -1, 1], allowed: new Uint8Array([1]) } as unknown as Parameters<typeof shareOutside>[2];
  expect(shareOutside(new Float32Array([1.5, 1.5, 2, 0]), view, grid)).toBe(0);
  expect(shareOutside(new Float32Array([1.5, 0.5, 9, 1.5]), view, grid)).toBe(0.5);
});
