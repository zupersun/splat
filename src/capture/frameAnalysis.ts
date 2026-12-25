// Measures each live camera frame: how sharp it is, how bright it is, and how
// far the picture moved since the previous frame. The focus score and the
// block-projection motion estimate follow Splat.js's src/io/video.js (MIT),
// reworked to run live and to keep the direction of the movement.

const BLOCKS = 4;
const MOTION_WIDTH = 144;
const MAX_SHIFT = 12;
/** Below this, a block has too little detail to tell where it moved. */
const MIN_DETAIL = 0.8;

/** Movement of one part of the picture, as a fraction of the frame width. */
export interface BlockMotion {
  dx: number;
  dy: number;
}

export interface FrameStats {
  /** Higher is sharper. Only comparable between frames of the same scene. */
  focus: number;
  /** Mean brightness, 0 to 1. */
  brightness: number;
  /** Share of the picture that has enough detail to track, 0 to 1. */
  texturedFraction: number;
  /** 4x4 grid, row by row. Null where there is no previous frame or no detail. */
  blocks: (BlockMotion | null)[];
}

interface Projection {
  values: Float64Array;
  detail: number;
}

interface BlockProjections {
  x: Projection;
  y: Projection;
}

export class FrameAnalyzer {
  private readonly gray: Float32Array;
  private readonly smooth: Float32Array;
  private readonly scratch: Float32Array;
  private readonly step: number;
  private previous: BlockProjections[] | null = null;

  constructor(
    private readonly width: number,
    private readonly height: number,
  ) {
    const n = width * height;
    this.gray = new Float32Array(n);
    this.smooth = new Float32Array(n);
    this.scratch = new Float32Array(n);
    this.step = Math.max(1, Math.round(width / MOTION_WIDTH));
  }

  analyze(rgba: Uint8ClampedArray): FrameStats {
    const { gray, smooth, scratch, width, height } = this;
    let sum = 0;
    for (let i = 0; i < gray.length; i++) {
      const v = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2];
      gray[i] = v;
      sum += v;
    }
    // Without this blur, sensor noise in a dark room scores as sharpness.
    gaussianBlur(gray, width, height, scratch, smooth);

    const current = this.projectBlocks();
    const previous = this.previous;
    this.previous = current;

    return {
      focus: focusScore(smooth, width, height),
      brightness: sum / gray.length / 255,
      texturedFraction: current.filter(hasDetail).length / current.length,
      blocks: current.map((block, i) => (previous ? this.blockMotion(previous[i], block) : null)),
    };
  }

  private blockMotion(before: BlockProjections, after: BlockProjections): BlockMotion | null {
    if (!hasDetail(before) || !hasDetail(after)) return null;
    const scale = this.step / this.width;
    const shift = (a: Projection, b: Projection) =>
      a.detail >= MIN_DETAIL && b.detail >= MIN_DETAIL ? findShift(a.values, b.values) * scale : 0;
    return { dx: shift(before.x, after.x), dy: shift(before.y, after.y) };
  }

  /** Collapses each block to its average column and average row, which is enough to find how it slid. */
  private projectBlocks(): BlockProjections[] {
    const { smooth, width, height, step } = this;
    const bw = Math.floor(width / step / BLOCKS);
    const bh = Math.floor(height / step / BLOCKS);
    const out: BlockProjections[] = [];
    for (let by = 0; by < BLOCKS; by++) {
      for (let bx = 0; bx < BLOCKS; bx++) {
        const x = new Float64Array(bw);
        const y = new Float64Array(bh);
        for (let j = 0; j < bh; j++) {
          const row = (by * bh + j) * step * width;
          for (let i = 0; i < bw; i++) {
            const v = smooth[row + (bx * bw + i) * step];
            x[i] += v / bh;
            y[j] += v / bw;
          }
        }
        out.push({ x: { values: x, detail: detailOf(x) }, y: { values: y, detail: detailOf(y) } });
      }
    }
    return out;
  }
}

const hasDetail = (block: BlockProjections) => block.x.detail >= MIN_DETAIL || block.y.detail >= MIN_DETAIL;

/** Spread of the slope. A smooth lighting gradient scores 0, because it looks the same after sliding. */
function detailOf(values: Float64Array): number {
  const n = values.length - 1;
  let sum = 0;
  let squares = 0;
  for (let i = 0; i < n; i++) {
    const d = values[i + 1] - values[i];
    sum += d;
    squares += d * d;
  }
  return Math.sqrt(Math.max(0, squares / n - (sum / n) ** 2));
}

/** How many pixels `b` is slid relative to `a`, to a fraction of a pixel. */
function findShift(a: Float64Array, b: Float64Array): number {
  const errors = new Float64Array(2 * MAX_SHIFT + 1);
  let best = 0;
  for (let k = 0; k < errors.length; k++) {
    const s = k - MAX_SHIFT;
    let sum = 0;
    let squares = 0;
    let count = 0;
    for (let i = Math.max(0, -s); i < Math.min(a.length, a.length - s); i++) {
      const d = a[i] - b[i + s];
      sum += d;
      squares += d * d;
      count++;
    }
    // Subtracting the mean ignores the camera's automatic brightness changes.
    errors[k] = squares / count - (sum / count) ** 2;
    if (errors[k] < errors[best]) best = k;
  }
  if (best === 0 || best === errors.length - 1) return best - MAX_SHIFT;
  const curve = errors[best - 1] - 2 * errors[best] + errors[best + 1];
  const offset = curve > 1e-9 ? (0.5 * (errors[best - 1] - errors[best + 1])) / curve : 0;
  return best - MAX_SHIFT + offset;
}

function gaussianBlur(src: Float32Array, w: number, h: number, tmp: Float32Array, dst: Float32Array): void {
  const [k2, k1, k0] = [0.0614, 0.2448, 0.3876];
  for (let y = 0; y < h; y++) {
    const r = y * w;
    for (let x = 0; x < w; x++) {
      const l1 = Math.max(0, x - 1);
      const l2 = Math.max(0, x - 2);
      const r1 = Math.min(w - 1, x + 1);
      const r2 = Math.min(w - 1, x + 2);
      tmp[r + x] = k0 * src[r + x] + k1 * (src[r + l1] + src[r + r1]) + k2 * (src[r + l2] + src[r + r2]);
    }
  }
  for (let y = 0; y < h; y++) {
    const r = y * w;
    const u1 = Math.max(0, y - 1) * w;
    const u2 = Math.max(0, y - 2) * w;
    const d1 = Math.min(h - 1, y + 1) * w;
    const d2 = Math.min(h - 1, y + 2) * w;
    for (let x = 0; x < w; x++) {
      dst[r + x] = k0 * tmp[r + x] + k1 * (tmp[u1 + x] + tmp[d1 + x]) + k2 * (tmp[u2 + x] + tmp[d2 + x]);
    }
  }
}

/** Laplacian variance and Sobel energy, combined evenly on a log scale. */
function focusScore(g: Float32Array, w: number, h: number): number {
  let lapSum = 0;
  let lapSquares = 0;
  let sobel = 0;
  const n = (w - 2) * (h - 2);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const lap = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - w] - g[i + w];
      lapSum += lap;
      lapSquares += lap * lap;
      const gx = g[i - w + 1] + 2 * g[i + 1] + g[i + w + 1] - g[i - w - 1] - 2 * g[i - 1] - g[i + w - 1];
      const gy = g[i + w - 1] + 2 * g[i + w] + g[i + w + 1] - g[i - w - 1] - 2 * g[i - w] - g[i - w + 1];
      sobel += gx * gx + gy * gy;
    }
  }
  const lapVariance = Math.max(0, lapSquares / n - (lapSum / n) ** 2);
  return Math.expm1(0.5 * Math.log1p(lapVariance) + 0.5 * Math.log1p(sobel / n));
}
