import { SolveAhead } from '../build/solveAhead';
import { BUILD_VERSION, outlinesOf } from '../build/version';
import type { Tap } from '../cutout/cutOutObject';
import { LiveOutlines } from '../cutout/liveOutlines';
import type { Outline, Outliner } from '../cutout/outliner';
import { inView } from '../inView';
import { keepAwake } from '../keepAwake';
import { phoneLog } from '../phoneLog';
import { pausesIn, ScanGone, type CameraInfo, type CapturedFrame, type ScanStore } from '../store/scanStore';
import { closeCamera, hasShape, openCamera } from './camera';
import { Doubts, type Doubt } from './doubt';
import { noteFilming } from './filmingDied';
import { FrameAnalyzer, type FrameStats } from './frameAnalysis';
import { FramePicker, typicalDistance } from './framePicker';
import { chooseHint, type Hint } from './guidance';
import { MAX_FRAMES, MIN_FRAMES } from './limits';
import { LookAhead } from './lookAhead';
import { Coverage, type Progress } from './coverage';
import { MotionSensor, type Quaternion } from './motion';
import { middleOf, type Look } from './sides';
import { Spot } from './spot';
import type { Sightings } from '../shape/features';

const ANALYSIS_LONG_EDGE = 512;
const ANALYSIS_INTERVAL_MS = 60;
const HINT_HOLD_MS = 800;
/** Outlines that come later than this many pictures are not worth lighting up any more. */
const MOST_WAITING = 4;
const PROGRESS_INTERVAL_MS = 500;
/** The camera may go dark for a blink. */
const MUTED_MS = 1000;
/** Without another picture for this long, though enough was filmed. While filming one comes about every half second. */
const PERHAPS_DONE_MS = 1000;

/** Why the camera stopped before the person was done. */
export type PauseReason = 'interrupted' | 'rotated';
/** 'dropped' is stopped to be deleted, 'full' is every side filmed, 'cut' is out of pictures before that. What pauses a scan is an end when filming has not begun. */
export type EndReason = 'done' | 'dropped' | 'full' | 'cut' | 'storage' | 'gone' | PauseReason;

/** The phone has no space left for this page. */
export const isFull = (error: unknown): boolean => (error as Error | null)?.name === 'QuotaExceededError';

export interface ScanHandlers {
  /** `knowsDirection` is false when the phone does not say which way it faces. */
  onProgress(frames: number, progress: Progress, knowsDirection: boolean): void;
  onHint(hint: Hint): void;
  /** The object in one of the pictures, a moment after that was taken. They come in filming order. */
  onOutline(picture: number, outline: Outline): void;
  /** The outlines are probably wrong, or no longer. */
  onDoubt(doubt: Doubt | null): void;
  /** How far the object has moved since the picture of the last outline, in shares of the picture's width. Null while that is not clear. */
  onDrift(moved: { dx: number; dy: number } | null): void;
  /** The camera is off, and nothing happens until `resume` or `finish`. */
  onPause(reason: PauseReason, frames: number): void;
  /** Called once, after every kept frame has been saved. `live` may still be making outlines. */
  onEnd(reason: EndReason, scanId: number | undefined, frames: number, live?: LiveOutlines): void;
}

/**
 * Runs one scan. Shows the live camera until `begin` says which object to film,
 * then watches it and saves the frames worth building the splat from. While the
 * person films, the landmarks and the object are looked for in those.
 */
export class ScanSession {
  private picker = new FramePicker();
  private analyzer: FrameAnalyzer;
  private readonly small: CanvasRenderingContext2D;
  private readonly held: CanvasRenderingContext2D;
  /** By the clock that stands still during a pause, like all times here. See `clock`. */
  private startedAt = 0;
  /** Pictures from before the last pause, and those since. */
  private earlier = 0;
  private saves: Promise<void>[] = [];
  /** These run along with the camera. */
  private stream: MediaStream | undefined;
  private motion!: MotionSensor;
  private allowSleep = () => {};
  private nextFrame = 0;
  /** Since when there is a pause, and how long all earlier ones took together. */
  private pausedAt: number | undefined;
  private paused = 0;
  private resuming = false;
  /** The next picture is the first one after a pause. */
  private afterPause = false;
  /** The object may have moved since the pictures before this one, so they are not lit up. */
  private litFrom = 0;
  private readonly coverage = new Coverage();
  /** When the earlier pictures that the guide has not seen again yet were taken. */
  private readonly again: number[] = [];
  /** Where the object was in the last picture that was looked at. */
  private place: { x: number; y: number } | undefined;
  private lastProgress = -Infinity;
  private readonly ahead: LookAhead;
  /** The picture that the person chooses the object in. It becomes the first one. */
  private first: { image: Promise<Blob>; turn: Quaternion | undefined } | undefined;
  private outliner: Outliner | undefined;
  private live: LiveOutlines | undefined;
  private seenLast: ImageData | undefined;
  /** Where the object of the last outline is now. */
  private spot: Spot | undefined;
  private doubts = new Doubts();
  private doubt: Doubt | null = null;
  /** How the phone was held, for every picture. */
  private turns: (Quaternion | undefined)[] = [];
  /** Which pictures came first after a pause. */
  private pauses: number[] = [];
  private focuses: number[] = [];
  /** So many of the pictures have been looked at. */
  private understood = 0;
  /** When the last picture was taken, and how many there were when the scan last seemed over. */
  private keptAt = 0;
  private perhapsAll = 0;
  /** The newest picture that has an outline. */
  private outlined = 0;
  /** By number, small copies of the last pictures that have no outline yet. */
  private readonly waiting = new Map<number, ImageData>();
  private noLongerFilming = () => {};
  /** Undefined until filming has begun. */
  private scanId: number | undefined;
  private beginning = false;
  /** Settles when the scan is in storage and in hand. */
  private begun: Promise<void> = Promise.resolve();
  private ended = false;
  private frameCount = 0;
  private heldFocus = 0;
  private heldTime = 0;
  private heldTurn: Quaternion | undefined;
  private heldSmall: ImageData | undefined;
  private lastAnalysis = -Infinity;
  private speed = 0;
  private hint: Hint | null = null;
  private hintSince = -Infinity;

  /**
   * Call from a tap. Rejects with the browser's own error if the camera cannot
   * start. For an earlier scan, give the `camera` that it was filmed with.
   */
  static async start(video: HTMLVideoElement, store: ScanStore, handlers: ScanHandlers, camera?: CameraInfo): Promise<ScanSession> {
    const opened = await openCamera(video, camera);
    try {
      return new ScanSession(video, opened.stream, store, handlers, opened.camera);
    } catch (error) {
      closeCamera(video, opened.stream);
      throw error;
    }
  }

  private constructor(
    private readonly video: HTMLVideoElement,
    stream: MediaStream,
    private readonly store: ScanStore,
    private readonly handlers: ScanHandlers,
    private readonly camera: CameraInfo,
  ) {
    const scale = Math.min(1, ANALYSIS_LONG_EDGE / Math.max(camera.width, camera.height));
    const width = Math.round(camera.width * scale);
    const height = Math.round(camera.height * scale);
    this.analyzer = new FrameAnalyzer(width, height);
    this.small = canvasContext(width, height, true);
    this.held = canvasContext(camera.width, camera.height, false);
    // Last, because nothing stops these when making a canvas fails.
    const saveSightings: ScanStore['saveSightings'] = (id, index, sightings) => {
      this.live?.options.solving?.sightings(index, sightings);
      return store.saveSightings(id, index, sightings);
    };
    this.ahead = new LookAhead({ saveSightings }, (look, picture) => {
      this.understood = picture + 1;
      const earlier = this.again.shift();
      if (earlier !== undefined) return this.addAgain(look, picture, earlier);
      this.place = look.place;
      this.coverage.add(look, this.clock(), picture, this.focuses[picture]);
    });
    this.watch(stream);
    document.addEventListener('visibilitychange', this.checkCamera);
  }

  private watch(stream: MediaStream): void {
    this.stream = stream;
    this.allowSleep = keepAwake();
    this.motion = new MotionSensor();
    const [track] = stream.getVideoTracks();
    track.addEventListener('ended', this.checkCamera);
    // Something else may take the camera while the page stays in view, a call for one. Then the picture freezes.
    track.addEventListener('mute', () => setTimeout(() => { if (track.muted && this.stream === stream) this.pause('interrupted'); }, MUTED_MS));
  }

  private stopWatching(): void {
    if (!this.stream) return;
    this.video.cancelVideoFrameCallback(this.nextFrame);
    closeCamera(this.video, this.stream);
    this.stream = undefined;
    this.allowSleep();
    this.motion.stop();
    this.noLongerFilming();
  }

  private readonly checkCamera = () => {
    if (this.stream && (document.hidden || this.stream.getVideoTracks()[0].readyState === 'ended')) this.pause('interrupted');
  };

  private clock(now = performance.now()): number {
    return (this.pausedAt ?? now) - this.paused;
  }

  /** Takes what is on screen now, to choose the object in. Null when the phone has been turned sideways. */
  still(): { picture: Promise<Blob>; canvas: HTMLCanvasElement } | null {
    if (this.ended || this.beginning) return null;
    if (this.hasRotated()) {
      void this.end('rotated');
      return null;
    }
    this.held.drawImage(this.video, 0, 0, this.camera.width, this.camera.height);
    this.first = { image: encode(this.held.canvas), turn: this.motion.latest };
    this.waiting.set(0, this.smallNow());
    return { picture: this.first.image, canvas: this.held.canvas };
  }

  /** The last still, as it will be kept. */
  get stillPicture(): Promise<Blob> | undefined {
    return this.first?.image;
  }

  /**
   * Starts filming the object that was tapped in the last still. With `outliner`
   * it is outlined in every picture on the way.
   */
  begin(tap: Tap, outliner?: Outliner): Promise<void> {
    const { first } = this;
    if (this.beginning || this.ended || !first) return this.begun;
    if (this.hasRotated()) return this.end('rotated');
    return this.film(outliner, async () => {
      const image = await first.image;
      if (this.ended) return; // Stopped in the meantime.
      const id = (this.scanId = await this.store.createScan(this.camera));
      await this.store.saveProgress(id, { version: BUILD_VERSION, tap });
      await this.store.addFrame(id, 0, { image, time: 0, focus: 0, turn: first.turn });
      this.frameCount = this.earlier = 1;
      this.turns = [first.turn];
      this.startedAt = this.clock();
      if (this.ended) return;
      this.ahead.add(id, 0, image, { tap }, first.turn);
      this.outline(tap, { pictures: [image], outlines: [] });
    });
  }

  /**
   * Goes on filming a scan that is in storage, instead of `begin`: the phone
   * threw the page away, or the person wants to show more. It does not end by
   * itself before they have.
   */
  goOn(scanId: number, outliner?: Outliner): Promise<void> {
    if (this.beginning || this.ended) return this.begun;
    return this.film(outliner, async () => {
      this.scanId = scanId;
      const { frames, tap, outlines, sightings } = await this.takeUp();
      this.startedAt = this.clock() - (frames.at(-1)?.time ?? 0);
      if (this.ended) return;
      // The guide has to see all of them again. Meanwhile filming goes on.
      this.coverage.expectMore();
      this.again.push(...frames.map(({ time }) => time));
      frames.forEach(({ image, turn, afterPause }, i) => {
        const middle = outlines[i] && middleOf(outlines[i]);
        if (middle) this.ahead.outlined({ picture: i, ...middle });
        this.ahead.add(scanId, i, image, { afterPause, tap: i === tap?.picture ? tap : undefined }, turn, { sightings: sightings[i] });
      });
    });
  }

  /** What an earlier picture shows, at the time when it was taken: which turns belong together depends on that. */
  private addAgain(look: Look, picture: number, time: number): void {
    this.coverage.add(look, this.startedAt + time, picture, this.focuses[picture]);
    if (!this.again.length) this.coverage.cameBack(this.clock());
  }

  private film(outliner: Outliner | undefined, prepare: () => Promise<void>): Promise<void> {
    this.beginning = true;
    this.outliner = outliner;
    this.noLongerFilming = noteFilming(outliner !== undefined);
    this.begun = prepare().then(
      () => this.waitForFrame(),
      (error) => this.end(reasonOf(error)),
    );
    return this.begun;
  }

  /** The scan as it is in storage, and its outlines from where they stopped. */
  private async takeUp(): Promise<{ frames: CapturedFrame[]; tap?: Tap; outlines: (Outline | undefined)[]; sightings: (Sightings | undefined)[] }> {
    const { frames, tap } = await this.store.reopen(this.scanId!);
    this.frameCount = this.earlier = this.litFrom = frames.length;
    this.turns = frames.map(({ turn }) => turn);
    this.pauses = pausesIn(frames);
    this.focuses = frames.map(({ focus }) => focus);
    this.saves = [];
    this.afterPause = true;
    const sightings = await this.store.sightings(this.scanId!);
    const outlines = tap ? await this.store.outlines(this.scanId!, outlinesOf(tap)) : [];
    outlines.forEach((outline, i) => outline && this.coverage.outlined(i, outline));
    if (tap) {
      this.outline(tap, { pictures: frames.map(({ image }) => image), outlines });
      sightings.forEach((found, i) => found && this.live?.options.solving?.sightings(i, found));
    }
    return { frames, tap, outlines, sightings };
  }

  /** The camera is stopped, because a hidden page gets no pictures, and an iPhone ends it. */
  private pause(reason: PauseReason): void {
    if (this.ended || this.pausedAt !== undefined) return;
    if (!this.beginning) return void this.end(reason);
    this.pausedAt = performance.now();
    this.stopWatching();
    this.stopOutlining();
    this.spot = this.seenLast = this.heldSmall = undefined;
    this.waiting.clear();
    this.doubts = new Doubts();
    this.tellDoubt(null);
    phoneLog('filming paused:', reason, this.frameCount);
    this.handlers.onPause(reason, this.frameCount);
  }

  /** The model takes some 300 MB, and phones throw hidden pages away by their size. */
  private stopOutlining(): void {
    if (!this.live) return;
    this.live.stop();
    this.live = undefined;
    this.perhapsAll = 0;
    this.outliner!.close(new Error('Filming is paused'));
  }

  /** Goes on after a pause. Call from a tap. Rejects like `start`, and then it stays paused. False when it was stopped or paused again meanwhile. */
  async resume(): Promise<boolean> {
    if (this.pausedAt === undefined || this.resuming || this.ended) return false;
    this.resuming = true;
    try {
      const { stream } = await openCamera(this.video, this.camera);
      if (this.ended) {
        closeCamera(this.video, stream);
        return false;
      }
      this.watch(stream);
      await this.begun;
      await Promise.allSettled(this.saves);
      await this.takeUp();
    } catch (error) {
      if (!this.stream) throw error;
      void this.end(reasonOf(error));
    } finally {
      this.resuming = false;
    }
    if (this.ended) return false;
    this.noLongerFilming = noteFilming(this.outliner !== undefined);
    // These compare with the pictures just before.
    const { width, height } = this.small.canvas;
    this.picker = new FramePicker();
    this.analyzer = new FrameAnalyzer(width, height);
    this.lastAnalysis = -Infinity;
    this.speed = 0;
    this.place = undefined;
    this.paused += performance.now() - this.pausedAt;
    this.pausedAt = undefined;
    this.coverage.goOn(this.clock());
    this.waitForFrame();
    this.checkCamera(); // The person may have left again while it started.
    return this.stream !== undefined;
  }

  private outline(tap: Tap, before: { pictures: Blob[]; outlines: (Outline | undefined)[] }): void {
    if (this.ended || !this.outliner || !this.stream) return;
    this.live = this.outlineWith(this.outliner, this.scanId!, tap, before);
  }

  private outlineWith(outliner: Outliner, scanId: number, tap: Tap, before: { pictures: Blob[]; outlines: (Outline | undefined)[] }): LiveOutlines {
    const live: LiveOutlines = new LiveOutlines(outliner, tap, {
      onPicked: () => void this.store.saveProgress(scanId, { tap: live.tap }).catch(() => {}), // The build finds it again.
      onOutline: (picture, outline) => {
        // No space left, most likely. The pictures matter more, and the build has these already or makes them again.
        this.store.saveOutline(scanId, picture, outlinesOf(tap), outline).catch(() => {});
        if (this.ended) return;
        this.coverage.outlined(picture, outline);
        if (picture < this.litFrom) return;
        this.outlined = picture;
        const middle = middleOf(outline);
        if (middle) this.ahead.outlined({ picture, ...middle });
        const doubt = this.doubts.add(outline);
        this.tellDoubt(this.isLate ? null : doubt);
        const small = this.waiting.get(picture);
        this.waiting.delete(picture);
        this.spot = small && new Spot(small, outline);
        // Too late to say where the object is by now. Better no border than one beside it.
        if (!small) return this.handlers.onDrift(null);
        this.handlers.onOutline(picture, outline);
        this.follow();
      },
      onGaveUp: () => {
        if (this.ended) return;
        this.spot = undefined;
        this.handlers.onDrift(null);
        this.tellDoubt(null);
      },
      solving: new SolveAhead(),
    }, before);
    return live;
  }

  /** What the last outline showed may no longer be so. */
  private get isLate(): boolean {
    return this.frameCount - 1 - this.outlined >= MOST_WAITING;
  }

  /** What the newest pictures show is not known yet, and it may change everything. One is nearly always being looked at while the phone moves. */
  private get isBehind(): boolean {
    const waits = this.live?.isRunning && this.outlined > 0;
    return this.ahead.behind > 1 || (!!waits && this.outlined < this.frameCount - 2);
  }

  /** What the person reads from now on, if it says that the scan ends. It never does without having said so. */
  reads(lastWords: string | undefined): void {
    this.coverage.told(lastWords, this.clock());
  }

  private tellDoubt(doubt: Doubt | null): void {
    if (doubt === this.doubt) return;
    this.doubt = doubt;
    this.handlers.onDoubt(doubt);
  }

  private smallNow(): ImageData {
    const { width, height } = this.small.canvas;
    this.small.drawImage(this.video, 0, 0, width, height);
    return this.small.getImageData(0, 0, width, height);
  }

  /** Keeps the light on the object between one outline and the next. */
  private follow(): void {
    if (this.spot && this.seenLast) this.handlers.onDrift(this.spot.find(this.seenLast));
  }

  finish(reason: 'done' | 'dropped' = 'done'): void {
    void this.end(reason);
  }

  private waitForFrame(): void {
    if (this.ended || this.pausedAt !== undefined) return;
    this.nextFrame = this.video.requestVideoFrameCallback((time) => {
      const now = this.clock(time);
      if (now - this.lastAnalysis >= ANALYSIS_INTERVAL_MS) this.look(now);
      this.waitForFrame();
    });
  }

  private look(now: number): void {
    const { video, held, camera } = this;
    if (this.hasRotated()) return this.pause('rotated');
    const pixels = this.smallNow();
    const stats = this.analyzer.analyze(pixels.data);
    this.seenLast = pixels;
    this.follow();
    const turn = this.motion.latest;
    const { isBestSoFar, keep } = this.picker.add(stats, now, turn, this.coverage.pace(MAX_FRAMES - this.frameCount, this.frameCount - this.understood), this.place);
    if (isBestSoFar) {
      held.drawImage(video, 0, 0, camera.width, camera.height);
      this.heldFocus = stats.focus;
      this.heldTime = this.clock() - this.startedAt;
      this.heldTurn = turn;
      this.heldSmall = pixels;
    }
    this.updateHint(stats, now);
    this.lastAnalysis = now;
    if (keep) this.keepHeldFrame();
    if (this.frameCount >= MIN_FRAMES && !this.isBehind && this.coverage.isOver(now)) void this.end('full');
    this.solveIfOver(now);
    if (now - this.lastProgress >= PROGRESS_INTERVAL_MS) {
      this.lastProgress = now;
      this.handlers.onProgress(this.frameCount, this.coverage.progress(now), turn !== undefined);
    }
  }

  /** Whoever has filmed enough and takes no more pictures is probably done. The time until that is certain is used to find the cameras. */
  private solveIfOver(now: number): void {
    const { frameCount } = this;
    if (this.ended || frameCount < MIN_FRAMES || !this.coverage.mayEnd || now - this.keptAt < PERHAPS_DONE_MS) return;
    if (this.perhapsAll === frameCount || this.ahead.behind || this.outlined !== frameCount - 1) return;
    this.perhapsAll = frameCount;
    this.live?.options.solving?.perhapsAll(this.turns, this.pauses);
  }

  /** The canvases have the shape that the video had at the start. */
  private hasRotated(): boolean {
    return !hasShape(this.video, this.camera);
  }

  private keepHeldFrame(): void {
    const index = this.frameCount++;
    this.turns[index] = this.heldTurn;
    if (this.afterPause) this.pauses.push(index);
    this.focuses[index] = this.heldFocus;
    this.keptAt = this.clock();
    if (this.live && this.heldSmall) this.waiting.set(index, this.heldSmall);
    this.waiting.delete(index - MOST_WAITING);
    if (this.isLate) this.tellDoubt(null);
    const save = this.save(index, { time: this.heldTime, focus: this.heldFocus, turn: this.heldTurn, ...(this.afterPause && { afterPause: true }) });
    this.afterPause = false;
    save.catch((error) => void this.end(reasonOf(error)));
    this.saves.push(save);
    if (this.frameCount >= MAX_FRAMES) void this.end(this.coverage.isEnough ? 'full' : 'cut');
  }

  private async save(index: number, details: Omit<CapturedFrame, 'image'>): Promise<void> {
    const image = await encode(this.held.canvas);
    const frame = { image, ...details };
    await this.store.addFrame(this.scanId!, index, frame).catch((error) => this.saveAgain(index, frame, error));
    if (!this.ended) this.ahead.add(this.scanId!, index, image, { afterPause: details.afterPause }, details.turn);
    this.live?.add(index, image);
  }

  private async saveAgain(index: number, frame: CapturedFrame, error: unknown): Promise<void> {
    if (error instanceof ScanGone) throw error;
    phoneLog('a picture was not saved:', String(error));
    // The phone may drop what a hidden page was saving.
    await inView();
    // From here on this scan can be built, so it matters more than the last one.
    if (isFull(error) && index >= MIN_FRAMES) await this.store.removeOthers(this.scanId!);
    await this.store.addFrame(this.scanId!, index, frame);
  }

  private updateHint(stats: FrameStats, now: number): void {
    if (this.lastAnalysis === -Infinity) return;
    const seconds = (now - this.lastAnalysis) / 1000;
    this.speed += 0.3 * (typicalDistance(stats.blocks) / seconds - this.speed);
    const next = chooseHint({
      brightness: stats.brightness,
      texturedFraction: stats.texturedFraction,
      speed: this.speed,
    });
    if (next === this.hint || now - this.hintSince < HINT_HOLD_MS) return;
    this.hint = next;
    this.hintSince = now;
    this.handlers.onHint(next);
  }

  private async end(reason: EndReason): Promise<void> {
    if (this.ended) return;
    this.ended = true;
    document.removeEventListener('visibilitychange', this.checkCamera);
    this.stopWatching();
    this.ahead.stop();
    const saved = await Promise.allSettled(this.saves);
    releaseCanvas(this.small);
    releaseCanvas(this.held);
    const kept = saved.filter((s) => s.status === 'fulfilled').length;
    this.handlers.onEnd(reason, this.scanId, this.earlier + kept, this.live);
  }
}

/** Copies the picture right away, so the canvas can be reused immediately. */
async function encode(canvas: HTMLCanvasElement): Promise<Blob> {
  const image = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
  if (!image) throw new Error('The browser could not encode a frame');
  return image;
}

function canvasContext(width: number, height: number, willReadFrequently: boolean): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently, alpha: false });
  if (!context) throw new Error('Canvas is not available');
  return context;
}

/** iOS frees canvas memory late unless the canvas is shrunk by hand. */
function releaseCanvas({ canvas }: CanvasRenderingContext2D): void {
  canvas.width = 0;
  canvas.height = 0;
}

const reasonOf = (error: unknown): EndReason => (error instanceof ScanGone ? 'gone' : 'storage');
