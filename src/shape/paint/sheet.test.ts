import { describe, expect, it } from 'vitest';
import { paintSheet, type SheetView } from './sheet';

/** A page of 200 by 300 pixels, red at the top, blue at the bottom, with a white stripe, seen straight on by a camera that leans by `lean`. */
function view(lean: number, change: (rgb: number[], u: number, v: number) => number[] = (c) => c): SheetView {
  const [size, scale, middle] = [400, 300, 200];
  const [c, s] = [Math.cos(lean), Math.sin(lean)];
  const rgba = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [a, b] = [(x + 0.5 - middle) / scale, (y + 0.5 - middle) / scale];
      const [u, v] = [c * a + s * b, -s * a + c * b];
      const inside = Math.abs(u) < 1 / 3 && Math.abs(v) < 0.5;
      const colour = Math.abs(v) < 0.02 ? [255, 255, 255] : v < 0 ? [200, 40, 40] : [40, 40, 200];
      rgba.set([...(inside ? change(colour, u, v) : [90, 90, 90]), inside ? 255 : 0], (y * size + x) * 4);
    }
  }
  return { rgba, size, edge: { left: 0, top: 0, right: size, bottom: size }, H: [c * scale, -s * scale, middle, s * scale, c * scale, middle, 0, 0, 1] };
}

const COUNT = 24000;
/** Front splats come first. */
const front = (views: SheetView[]) => {
  const { splats } = paintSheet(views, COUNT);
  const all = Array.from({ length: splats.count }, (_, i) => ({ at: [...splats.centre.subarray(i * 3, i * 3 + 3)], colour: [...splats.colour.subarray(i * 3, i * 3 + 3)] }));
  return all.filter(({ at }) => at[2] === 0);
};
const size = (points: { at: number[] }[], k: number) => Math.max(...points.map(({ at }) => at[k])) - Math.min(...points.map(({ at }) => at[k]));

describe('paintSheet', () => {
  it('stands the sheet upright in its true shape, with the picture on it the right way up', () => {
    const points = front([view(0), view(0), view(0)]);
    expect(points.length).toBeGreaterThan(COUNT * 0.8);
    expect(points.length).toBeLessThan(COUNT * 1.2);
    expect(size(points, 1) / size(points, 0)).toBeCloseTo(1.5, 1);
    const top = points.filter(({ at }) => at[1] > 0.2);
    expect(top.every(({ colour: [r, , b] }) => r > b)).toBe(true);
  });

  it('straightens a sheet that was filmed a little askew', () => {
    const points = front([view(0.15), view(0.15), view(0.15)]);
    expect(size(points, 1) / size(points, 0)).toBeCloseTo(1.5, 1);
  });

  it('keeps the sides of a rectangle straight, even where outlines are ragged', () => {
    const ragged = view(0);
    for (let y = 40; y < 360; y += 20) for (let k = 0; k < 8; k++) for (let x = 100; x < 104; x++) ragged.rgba[((y + k) * 400 + x) * 4 + 3] = 0;
    const points = front([ragged, ragged, ragged]);
    const left = Math.min(...points.map(({ at }) => at[0]));
    const column = points.filter(({ at }) => at[0] < left + 1e-4);
    expect(column.length).toBe(new Set(points.map(({ at }) => at[1])).size);
  });

  it('is round when the sheet is', () => {
    const plate = view(0);
    for (let i = 0; i < 160000; i++) plate.rgba[i * 4 + 3] = Math.hypot((i % 400) - 200, Math.floor(i / 400) - 200) < 95 ? 255 : 0;
    const points = front([plate, plate, plate]);
    expect(Math.max(...points.map(({ at }) => Math.hypot(at[0], at[1])))).toBeLessThan(1.02);
  });

  it('leaves out a glare that only some pictures have', () => {
    const glare = (c: number[], u: number) => (u > 0.1 ? [255, 255, 255] : c);
    const points = front([view(0), view(0), view(0), view(0, glare), view(0, glare)]);
    const spot = points.filter(({ at, colour }) => at[1] > 0.2 && colour[1] > 0.5);
    expect(spot).toEqual([]);
  });

  it('keeps a part that runs off the edge of some pictures', () => {
    const cut = { ...view(0), edge: { left: 0, top: 150, right: 400, bottom: 400 } };
    for (let i = 0; i < 150 * 400; i++) cut.rgba.fill(0, i * 4, i * 4 + 4);
    const points = front([cut, cut, cut, view(0), view(0)]);
    expect(size(points, 1) / size(points, 0)).toBeCloseTo(1.5, 1);
    expect(points.filter(({ at }) => at[1] > 0.4).every(({ colour }) => colour[0] > 0.7)).toBe(true);
  });

  it('is plain grey from behind', () => {
    const { splats } = paintSheet([view(0), view(0), view(0)], COUNT);
    const last = Math.min(...Array.from({ length: splats.count }, (_, i) => splats.centre[i * 3 + 2]));
    let behind = 0;
    for (let i = 0; i < splats.count; i++) {
      if (splats.centre[i * 3 + 2] > last) continue;
      behind++;
      expect(splats.colour[i * 3]).toBeCloseTo(splats.colour[i * 3 + 2], 1);
    }
    expect(behind).toBeGreaterThan(100);
  });

  it('copes with a picture taken at a steep slant, which reaches metres past the sheet', () => {
    // Its right side is almost at the horizon of the sheet.
    const steep = 1.49;
    const slanted = view(0);
    slanted.H = [300 + 200 * steep, 0, 200, 200 * steep, 300, 200, steep, 0, 1];
    for (let i = 0; i < 160000; i++) {
      const [p, q] = [((i % 400) + 0.5 - 200) / 300, (Math.floor(i / 400) + 0.5 - 200) / 300];
      const u = p / (1 - steep * p);
      const v = q * (1 + steep * u);
      slanted.rgba[i * 4 + 3] = Math.abs(u) < 1 / 3 && Math.abs(v) < 0.5 ? 255 : 0;
    }
    const points = front([view(0), view(0), view(0), view(0), slanted]);
    expect(size(points, 1) / size(points, 0)).toBeCloseTo(1.5, 1);
  });

  it('gives a corner that no picture shows the colour beside it', () => {
    // Half the pictures end before its right side, the others before its bottom.
    const [narrow, low] = [view(0), view(0)];
    narrow.edge = { left: 0, top: 0, right: 285, bottom: 400 };
    low.edge = { left: 0, top: 0, right: 400, bottom: 335 };
    const points = front([narrow, low, narrow, low]);
    expect(size(points, 1) / size(points, 0)).toBeCloseTo(1.5, 1);
    const corner = points.filter(({ at }) => at[0] > 0.6 && at[1] < -0.92);
    expect(corner.length).toBeGreaterThan(10);
    expect(corner.every(({ colour: [r, g, b] }) => b > 0.6 && r < 0.3 && g < 0.3)).toBe(true);
  });
});
