// Outlines the object with MagicTouch, for browsers that cannot run the tracker.
// It has no memory: it outlines whatever a stroke is drawn across. So the stroke
// is carried from picture to picture, to where the object seems to have gone.

import type { InteractiveSegmenter } from '@mediapipe/tasks-vision';
import { back, turnMask, turnPoint, type Turned } from '../device/quarters';
import type { Engine, EngineOptions, Picked } from './engine';
import { openModel, SEGMENTER_FILES } from './files';
import type { Prompt } from './findObject';
import type { Seen } from './followObject';
import { areaOf, boxAround, contains, deepestPoint, edgeShare, partArea, sharedArea, spreadPoints, tidy, GRID, type Point } from './masks';
import { locate, MOTION_PIXELS, patternOf } from './motion';
import type { Pictures } from './pictures';
import { frameOf, paste, pointIn, regionOf, viewAround, type View } from './views';

/** The library's BrushMode.POSITIVE and NEGATIVE. */
const ON_THE_OBJECT = 1;
const NOT_ON_IT = 2;
/** Sizes of the first scribble around the tap, in shares of the view. */
const SCRIBBLES = [0.02, 0.05, 0.1];
/** Times the scribble is redrawn across what the last one found. */
const REDRAWS = 4;
/** An outline that covers more of the view, or of its rim, than this is the table. */
const MAX_AREA = 0.55;
const MAX_EDGE = 0.2;
/** Adding a part may not cost more of the object than this leaves. */
const KEEPS = 0.9;

/** From one picture to the next the object may look this much larger or smaller. */
const PLAUSIBLE = 1.6;
/** Lengths of the stroke, as shares of the object. A short one stays on the object when the place is a little off. */
const STROKES = [0.6, 0.2];

type Last = NonNullable<ReturnType<typeof patternOf>> & { /** In shares of the picture, from the middle of the object. */ stroke: Point[]; area: number };

export async function openSegmenter(pictures: Pictures, { files, delegate, onLoading }: EngineOptions): Promise<Engine> {
  const { InteractiveSegmenter: Segmenter } = await import('@mediapipe/tasks-vision');
  const model = await openModel(files, SEGMENTER_FILES, onLoading);
  const segmenter = await Segmenter.createFromOptions(
    { wasmLoaderPath: files + SEGMENTER_FILES.loader, wasmBinaryPath: files + SEGMENTER_FILES.program },
    { canvas: new OffscreenCanvas(1, 1), baseOptions: { modelAssetBuffer: model, delegate } },
  );
  return new SegmenterEngine(segmenter, pictures);
}

class SegmenterEngine implements Engine {
  private last: Last | null = null;
  /** How far the picture that it looks at was turned. */
  private turned: Turned = 0;

  constructor(
    private readonly segmenter: InteractiveSegmenter,
    private readonly pictures: Pictures,
  ) {}

  async find(picture: number, tap: Point): Promise<Picked | null> {
    const { width, height } = await this.pictures.size(picture);
    return this.findIn(picture, tap, Math.min(width, height));
  }

  private async findIn(picture: number, tap: Point, side: number): Promise<Picked | null> {
    const size = await this.pictures.size(picture);
    const [x, y] = [tap.x * size.width, tap.y * size.height];
    const view = viewAround({ left: x, top: y, right: x, bottom: y }, side, size);
    const at = pointIn({ x, y }, view)!;
    await this.look(picture, view);
    let best: { mask: Uint8Array; value: number } | null = null;
    for (const side of SCRIBBLES) {
      let stroke = [at, { x: at.x + side, y: at.y - side / 2 }, { x: at.x - side, y: at.y + side / 2 }];
      let area = 0;
      for (let n = 0; n < REDRAWS; n++) {
        const { mask, confidence } = this.outline(stroke);
        const now = areaOf(mask);
        if (partArea(mask, at) < now * 0.9 || !now || now > MAX_AREA || edgeShare(mask, frameOf(size, view)) > MAX_EDGE) break;
        const value = confidence + 0.03 * Math.log2(now);
        if (!best || value > best.value) best = { mask, value };
        if (Math.abs(now - area) < 0.03 * now) break;
        area = now;
        stroke = spreadPoints(mask, deepestPoint(mask), 4);
      }
    }
    if (!best) return null;
    const { mask } = best;
    return { picture, view, prompt: { points: spreadPoints(mask, deepestPoint(mask), 4), box: boxAround(mask)!, not: [] }, kept: { added: [tap], removed: [] } };
  }

  async correct(object: Picked, tap: Point): Promise<Picked | null> {
    const { picture, kept } = object;
    const size = await this.pictures.size(picture);
    const placeIn = (view: View) => pointIn({ x: tap.x * size.width, y: tap.y * size.height }, view);
    // Too far from the object for its view, so look at the whole picture.
    const from = placeIn(object.view) ? object : await this.findIn(picture, kept.added[0], Math.max(size.width, size.height));
    if (!from) return null;
    const { view, prompt } = from;
    const place = placeIn(view)!;
    await this.look(picture, view);
    const { mask } = this.outline(prompt.points, prompt.not);
    const wasIn = contains(mask, place);
    const points = wasIn ? prompt.points : [...prompt.points, place];
    const not = wasIn ? [...(prompt.not ?? []), place] : prompt.not;
    const next = this.outline(points, not).mask;
    const box = boxAround(next);
    if (contains(next, place) === wasIn || !box || edgeShare(next, frameOf(size, view)) > MAX_EDGE || (!wasIn && sharedArea(next, mask) < KEEPS * areaOf(mask))) return null;
    return { picture, view, prompt: { points, not, box }, kept: wasIn ? { ...kept, removed: [...kept.removed, tap] } : { ...kept, added: [...kept.added, tap] } };
  }

  async start(picture: number, view: View, { points, not }: Prompt): Promise<Seen> {
    await this.look(picture, view);
    const { mask, confidence } = this.outline(points, not);
    await this.remember(picture, view, mask);
    return { mask, view, confidence, visible: this.last !== null };
  }

  async follow(picture: number, view: View): Promise<Seen> {
    const { last } = this;
    const nothing = { mask: new Uint8Array(GRID * GRID), view, confidence: 0, visible: false };
    if (!last) return nothing;
    const size = await this.pictures.size(picture);
    const change = (mask: Uint8Array) => {
      if (edgeShare(mask, frameOf(size, view)) > MAX_EDGE) return Infinity; // The table, or the wall.
      const ratio = (areaOf(mask) * view.size ** 2) / last.area;
      return Math.max(ratio, 1 / Math.max(ratio, 1e-6));
    };
    let best: { mask: Uint8Array; confidence: number } | null = null;
    const consider = (stroke: Point[]) => {
      const answer = this.outline(stroke);
      if (!best || change(answer.mask) < change(best.mask)) best = answer;
      return answer.mask;
    };
    await this.look(picture, view);
    search: for (const place of locate(last, await this.small(picture))) {
      for (const length of STROKES) {
        const stroke = last.stroke
          .map(({ x, y }) => ({ x: ((place.x + x * length) * size.width - view.x) / view.size, y: ((place.y + y * length) * size.height - view.y) / view.size }))
          .filter(({ x, y }) => x > 0 && y > 0 && x < 1 && y < 1);
        if (!stroke.length) continue;
        const mask = consider(stroke);
        // A second stroke, across what the first one found, settles most doubts.
        if (change(mask) > 1.15 && change(mask) < 3) consider(spreadPoints(mask, deepestPoint(mask), 4));
        if (change(best!.mask) < PLAUSIBLE) break search;
      }
    }
    if (!best) return nothing;
    const { mask, confidence } = best as { mask: Uint8Array; confidence: number };
    const seen = { mask, view, confidence: confidence * Math.min(1, PLAUSIBLE / change(mask)), visible: areaOf(mask) > 0 };
    if (seen.confidence >= 0.8) await this.remember(picture, view, mask);
    return seen;
  }

  async close(): Promise<void> {
    this.segmenter.close();
  }

  private async small(picture: number) {
    const { width, height } = await this.pictures.size(picture);
    const scale = MOTION_PIXELS / Math.max(width, height);
    return this.pictures.small(picture, Math.round(width * scale), Math.round(height * scale));
  }

  private async remember(picture: number, view: View, mask: Uint8Array) {
    const size = await this.pictures.size(picture);
    const small = await this.small(picture);
    const pattern = patternOf(small, paste(tidy(mask, GRID), view, size, small.width, small.height));
    this.last = pattern && {
      ...pattern,
      stroke: spreadPoints(mask, deepestPoint(mask), 4).map(({ x, y }) => {
        const { left, top } = regionOf({ left: x, top: y, right: x, bottom: y }, view);
        return { x: left / size.width - pattern.x, y: top / size.height - pattern.y };
      }),
      area: areaOf(mask) * view.size ** 2,
    };
  }

  private async look(picture: number, view: View): Promise<void> {
    this.segmenter.setImage(await this.pictures.view(picture, view));
    this.turned = this.pictures.turned(picture);
  }

  private outline(stroke: Point[], not: Point[] = []): { mask: Uint8Array; confidence: number } {
    const answer = this.segmenter.segment([
      { brushMode: ON_THE_OBJECT, point: stroke.map((point) => turnPoint(point, this.turned)), isCompleted: true },
      ...not.map((point) => ({ brushMode: NOT_ON_IT, point: [turnPoint(point, this.turned)], isCompleted: true })),
    ]);
    const values = answer.getAsFloat32Array();
    const mask = new Uint8Array(GRID * GRID);
    const step = answer.width / GRID;
    let [sure, maybe] = [0, 0];
    for (let i = 0; i < mask.length; i++) {
      const value = values[Math.floor((Math.floor(i / GRID) + 0.5) * step) * answer.width + Math.floor(((i % GRID) + 0.5) * step)];
      mask[i] = Math.max(0, Math.min(255, Math.round(value * 255)));
      if (value > 0.7) sure++;
      if (value > 0.3) maybe++;
    }
    answer.close();
    // It gives no opinion of its own. A sharp outline is a sure one.
    return { mask: turnMask(mask, back(this.turned)), confidence: maybe ? sure / maybe : 0 };
  }
}
