// Draws the spots that are done as small lights on the object, over the live
// camera picture. Each comes on by itself, a moment after the others, and they
// all go out together when nobody knows where the object is.

import type { Turned } from '../device/quarters';
import type { Shown } from './lights';

/** Width of a light in shares of the way to the next one, and within what share of the screen's longer side it stays. */
const [WIDE, SMALLEST, LARGEST] = [0.3, 0.0045, 0.011];
/** Its glow is this many times as wide. */
const GLOW = 4;
/** Pixels of the drawn light. It is drawn once and then copied. */
const SPRITE = 96;
/** Milliseconds for one light to come on, up to so many later than the first, and for all to go out. */
const [ON, LATER, OUT] = [450, 500, 160];
/** Milliseconds in which the dots catch up with the object. Between two looks at the camera they already go on by themselves. */
const CATCH_UP = 20;
/** Above this many canvas pixels for every pixel of the page, nobody sees a difference. */
const SHARPEST = 2;

interface Light {
  since: number;
  delay: number;
  x: number;
  y: number;
  facing: number;
  /** Out of sight it is kept, so that it does not come on again. */
  isSeen: boolean;
}

export class Dots {
  private frame = 0;
  private lay: number | undefined;
  private readonly lights = new Map<number, Light>();
  private apart = 0;
  private strength = 0;
  private isLit = false;
  private before = 0;
  private readonly sprite = drawLight();

  /** `size` is how large the camera's pictures are. `onLit` hears whether any dots are on the screen. */
  constructor(private readonly canvas: HTMLCanvasElement, size: { width: number; height: number }, private readonly look: () => Shown | null, private readonly onLit: (isLit: boolean) => void) {
    const { clientWidth, clientHeight } = canvas;
    const shown = Math.max(clientWidth / size.width, clientHeight / size.height);
    const scale = Math.min(1, shown * Math.min(SHARPEST, devicePixelRatio));
    canvas.width = Math.round(size.width * scale);
    canvas.height = Math.round(size.height * scale);
    this.frame = requestAnimationFrame(this.draw);
  }

  /** How the screen shows the kept pictures: turned anticlockwise by so much. */
  turn(turned: Turned): void {
    this.canvas.dataset.turned = String(turned);
  }

  stop(): void {
    cancelAnimationFrame(this.frame);
    for (const canvas of [this.canvas, this.sprite]) canvas.width = canvas.height = 0; // iOS frees canvas memory late otherwise.
  }

  private readonly draw = (now: number) => {
    this.frame = requestAnimationFrame(this.draw);
    const passed = Math.min(100, now - this.before);
    this.before = now;
    const shown = this.look();
    if (shown) this.follow(shown, now, passed);
    const isLit = shown ? shown.spots.length > 0 : this.isLit;
    if (isLit !== this.isLit) this.onLit((this.isLit = isLit));
    this.strength = Math.max(0, Math.min(1, this.strength + (shown ? passed : -passed) / OUT));
    const { canvas, sprite, lights } = this;
    const context = canvas.getContext('2d')!;
    context.clearRect(0, 0, canvas.width, canvas.height);
    if (!this.strength) return;
    const size = GLOW * Math.max(canvas.width, canvas.height) * Math.max(SMALLEST, Math.min(LARGEST, WIDE * this.apart));
    for (const { since, delay, x, y, facing, isSeen } of lights.values()) {
      if (!isSeen) continue;
      const on = Math.max(0, Math.min(1, (now - since - delay) / ON));
      if (!on) continue;
      // Dots at the edge are seen from the side, and make way for those behind it.
      const edge = Math.min(1, facing * 2.2);
      context.globalAlpha = this.strength * edge * on * on * (3 - 2 * on);
      // It flares up a little when it comes on.
      const wide = size * (0.7 + 0.3 * edge) * (1 + 0.7 * Math.sin(Math.PI * on));
      context.drawImage(sprite, x * canvas.width - wide / 2, y * canvas.height - wide / 2, wide, wide);
    }
    context.globalAlpha = 1;
  };

  private follow({ lay, spots, apart }: Shown, now: number, passed: number): void {
    if (lay !== this.lay) this.lights.clear();
    // After it was out of sight they are where they belong at once.
    const nearer = this.strength && lay === this.lay ? 1 - Math.exp(-passed / CATCH_UP) : 1;
    this.lay = lay;
    this.apart = apart;
    // All go along by the same way, so that each stays in place on the object.
    let [dx, dy, count] = [0, 0, 0];
    for (const { id, x, y } of spots) {
      const old = this.lights.get(id);
      if (!old?.isSeen) continue;
      dx += x - old.x;
      dy += y - old.y;
      count++;
    }
    const [lagX, lagY] = count ? [(dx / count) * (1 - nearer), (dy / count) * (1 - nearer)] : [0, 0];
    for (const light of this.lights.values()) light.isSeen = false;
    for (const { id, x, y, facing } of spots) {
      const { since, delay } = this.lights.get(id) ?? { since: now, delay: ((id * 0.618) % 1) * LATER };
      this.lights.set(id, { since, delay, x: x - lagX, y: y - lagY, facing, isSeen: true });
    }
  }
}

/** A small white light with a soft glow. Around that it is a little darker, or nobody would see it on something white. */
function drawLight(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SPRITE;
  const context = canvas.getContext('2d')!;
  const middle = SPRITE / 2;
  const light = context.createRadialGradient(middle, middle, 0, middle, middle, middle);
  const core = 1 / GLOW;
  light.addColorStop(0, 'rgb(255 255 255 / 1)');
  light.addColorStop(core * 0.8, 'rgb(255 255 255 / 1)');
  light.addColorStop(core * 1.25, 'rgb(255 255 255 / 0.38)');
  light.addColorStop(core * 1.9, 'rgb(190 190 190 / 0.17)');
  light.addColorStop(core * 2.5, 'rgb(40 40 40 / 0.1)');
  light.addColorStop(1, 'rgb(0 0 0 / 0)');
  context.fillStyle = light;
  context.fillRect(0, 0, SPRITE, SPRITE);
  return canvas;
}
