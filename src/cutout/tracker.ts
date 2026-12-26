// Outlines the object with EdgeTAM, which follows a thing through a video. Runs
// on MediaPipe's MaskTracker. The scan's pictures are its video.

import type { MaskTracker } from '@mediapipe/tasks-vision';
import { back, turnBox, turnMask, turnPoint } from '../quarters';
import type { Engine, EngineOptions, Picked } from './engine';
import { openModel, TRACKER_FILES } from './files';
import { correct, findAgain, findRest, shown, thinIn, type Found, type Prompt } from './findObject';
import type { Seen } from './followObject';
import { openGraphics, type Graphics } from './gpu';
import { areaOf, boxAround, contains, fromRgba, type Point } from './masks';
import { VIEW_PIXELS, type Pictures } from './pictures';
import { addStrand } from './strand';
import { boxIn, frameOf, pointIn, reachesRim, regionOf, viewWith, type View } from './views';
import { findWhole } from './wholeObject';

/** The one object that is tracked. */
const OBJECT = 1;

/** MediaPipe waits for the graphics chip in a way that not every browser has. */
export const trackerSupported = () => 'Suspending' in WebAssembly;

export async function openTracker(pictures: Pictures, { files, delegate, onLoading, onLook }: EngineOptions): Promise<Engine> {
  const { MaskTracker: Tracker } = await import('@mediapipe/tasks-vision');
  const graphics = delegate === 'GPU' ? await openGraphics() : null;
  if (delegate === 'GPU' && !graphics) throw new Error('No usable graphics chip');
  const orFailure = <T>(work: Promise<T>) => (graphics ? Promise.race([work, graphics.failure]) : work);
  try {
    const model = await openModel(files + TRACKER_FILES.model, onLoading);
    const tracker = await orFailure(
      Tracker.createFromOptions(
        { wasmLoaderPath: files + TRACKER_FILES.loader, wasmBinaryPath: files + TRACKER_FILES.program },
        {
          baseOptions: { modelAssetBuffer: model, delegate },
          ...(graphics && { gpuOptions: { device: graphics.device } }),
          // It would zoom in on the object by itself, and cut parts off when the object jumps.
          enableRoiTracking: false,
        },
      ),
    );
    return new TrackerEngine(tracker, graphics, pictures, orFailure, onLook);
  } catch (error) {
    graphics?.close();
    throw error;
  }
}

class TrackerEngine implements Engine {
  /** The tracker only accepts times that go up. */
  private time = 0;

  constructor(
    private readonly tracker: MaskTracker,
    private readonly graphics: Graphics | null,
    private readonly pictures: Pictures,
    private readonly orFailure: <T>(work: Promise<T>) => Promise<T>,
    private readonly onLook: () => void,
  ) {}

  async find(picture: number, tap: Point): Promise<Picked | null> {
    const size = await this.pictures.size(picture);
    const best = await findWhole((view) => this.askIn(picture, view), tap, size);
    if (!best) return null;
    const more = await addStrand((view) => this.askIn(picture, view), best, best.answers, size);
    const { found, view } = more ?? best;
    // Blurred, a straw may be too wide to count as thin.
    return { picture, view, prompt: found.prompt, thin: thinIn(found.mask) ?? (more ? 'parts' : undefined), kept: { added: [tap], removed: [] } };
  }

  async correct(object: Picked, tap: Point): Promise<Picked | null> {
    const { picture, prompt, kept } = object;
    const size = await this.pictures.size(picture);
    const at = ({ x, y }: Point) => ({ x: x * size.width, y: y * size.height });
    let { view } = object;
    const { mask: seen, confidence } = await this.start(picture, view, prompt);
    const mask = shown(seen, object.thin);
    let found: Found = { mask, confidence, prompt, area: areaOf(mask) };
    const { x, y } = at(tap);
    /** How to ask for what was found in this view in another one. */
    const inOther = (wide: View) => {
      const from = view;
      return [(p: Point) => pointIn({ x: from.x + p.x * from.size, y: from.y + p.y * from.size }, wide), boxIn(regionOf(found.prompt.box, from), wide)] as const;
    };
    if (!pointIn(at(tap), view)) {
      const { left, top, right, bottom } = regionOf(prompt.box, view);
      // Not the whole picture, because there the model takes what is behind a thin part for the part.
      const wide = viewWith({ left: Math.min(left, x), top: Math.min(top, y), right: Math.max(right, x), bottom: Math.max(bottom, y) }, size);
      const again = await findAgain(this.askIn(picture, wide), found, ...inOther(wide));
      if (!again) return null;
      [found, view] = [again, wide];
    }
    const inView = (places: Point[]) => places.map((p) => pointIn(at(p), view)).filter((p) => p !== null);
    const place = pointIn(at(tap), view)!;
    const wasIn = contains(found.mask, place);
    const better = await correct(this.askIn(picture, view), found, place, { added: inView(kept.added), removed: inView(kept.removed) }, frameOf(size, view));
    if (!better) return null;
    found = better;
    const box = boxAround(found.mask)!;
    if (!wasIn && reachesRim(box, view, size)) {
      const wide = viewWith(regionOf(box, view), size);
      const whole = await findRest(this.askIn(picture, wide), found, ...inOther(wide));
      if (whole) [found, view] = [whole, wide];
    }
    return { picture, view, prompt: found.prompt, thin: thinIn(found.mask), kept: wasIn ? { ...kept, removed: [...kept.removed, tap] } : { ...kept, added: [...kept.added, tap] } };
  }

  private askIn(picture: number, view: View) {
    return (prompt: Prompt) => this.start(picture, view, prompt);
  }

  async start(picture: number, view: View, { points, box, not }: Prompt): Promise<Seen> {
    this.tracker.reset();
    const turned = this.pictures.turned(picture);
    const inTurned = (places: Point[]) => places.map((place) => turnPoint(place, turned));
    this.tracker.addObject(OBJECT, { positivePoints: inTurned(points), negativePoints: not && inTurned(not), box: turnBox(box, turned) });
    return this.follow(picture, view);
  }

  async follow(picture: number, view: View): Promise<Seen> {
    const pixels = await this.pictures.view(picture, view);
    const { objects } = await this.orFailure(this.tracker.trackForVideo(pixels, ++this.time));
    this.onLook();
    const { mask, score, iouPrediction } = objects[0];
    return { mask: turnMask(fromRgba(mask!.data, VIEW_PIXELS), back(this.pictures.turned(picture))), view, confidence: iouPrediction, visible: score > 0 };
  }

  async close(): Promise<void> {
    try {
      this.tracker.close();
    } finally {
      this.graphics?.close();
    }
  }
}
