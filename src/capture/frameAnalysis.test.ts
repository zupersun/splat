import { describe, expect, it } from 'vitest';
import { FrameAnalyzer } from './frameAnalysis';

const W = 144;
const H = 256;

/** Smooth random texture, sampled at any position so it can be moved by fractions of a pixel. */
function texture(x: number, y: number): number {
  const cell = 5;
  const gx = Math.floor(x / cell);
  const gy = Math.floor(y / cell);
  const fx = x / cell - gx;
  const fy = y / cell - gy;
  const at = (i: number, j: number) => {
    const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const top = at(gx, gy) * (1 - fx) + at(gx + 1, gy) * fx;
  const bottom = at(gx, gy + 1) * (1 - fx) + at(gx + 1, gy + 1) * fx;
  return 40 + 170 * (top * (1 - fy) + bottom * fy);
}

function image(sample: (x: number, y: number) => number): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const v = sample(x, y);
      rgba.set([v, v, v, 255], (y * W + x) * 4);
    }
  }
  return rgba;
}

const shifted = (dx: number, dy = 0) => image((x, y) => texture(x + dx, y + dy));

/** Horizontal motion blur: the average of the scene over a short sideways smear. */
const smeared = (px: number) =>
  image((x, y) => {
    let sum = 0;
    for (let i = 0; i < px; i++) sum += texture(x + i, y);
    return sum / px;
  });

const medianOf = (values: number[]) => [...values].sort((a, b) => a - b)[values.length >> 1];

describe('FrameAnalyzer', () => {
  it('scores a motion-blurred frame well below the same frame held still', () => {
    const analyzer = new FrameAnalyzer(W, H);
    const sharp = analyzer.analyze(shifted(0)).focus;
    const blurred = analyzer.analyze(smeared(9)).focus;
    expect(blurred).toBeLessThan(sharp * 0.6);
  });

  it('measures a sideways move as a signed fraction of the frame width', () => {
    const analyzer = new FrameAnalyzer(W, H);
    analyzer.analyze(shifted(0));
    const { blocks } = analyzer.analyze(shifted(4));
    const dx = medianOf(blocks.map((b) => b!.dx));
    // Sampling 4 px further right moves the picture 4 px left: 4 / 144 = 0.028.
    expect(dx).toBeCloseTo(-0.028, 2);
    expect(Math.abs(medianOf(blocks.map((b) => b!.dy)))).toBeLessThan(0.004);
  });

  it('measures a vertical move', () => {
    const analyzer = new FrameAnalyzer(W, H);
    analyzer.analyze(shifted(0));
    const { blocks } = analyzer.analyze(shifted(0, -4));
    expect(medianOf(blocks.map((b) => b!.dy))).toBeCloseTo(0.028, 2);
  });

  it('reports no motion for the first frame', () => {
    const { blocks } = new FrameAnalyzer(W, H).analyze(shifted(0));
    expect(blocks.every((b) => b === null)).toBe(true);
  });

  it('refuses to guess the motion of a blank wall', () => {
    const analyzer = new FrameAnalyzer(W, H);
    const noisyWall = (seed: number) =>
      image((x, y) => 128 + 3 * Math.sin(x * 12.9898 + y * 78.233 + seed));
    analyzer.analyze(noisyWall(1));
    const { blocks, texturedFraction } = analyzer.analyze(noisyWall(2));
    expect(blocks.every((b) => b === null)).toBe(true);
    expect(texturedFraction).toBe(0);
  });

  it('reports brightness between 0 and 1', () => {
    const analyzer = new FrameAnalyzer(W, H);
    expect(analyzer.analyze(image(() => 0)).brightness).toBe(0);
    expect(analyzer.analyze(image(() => 255)).brightness).toBeCloseTo(1, 5);
  });
});
