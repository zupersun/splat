// Lights up the object that was picked, over the live camera picture or over a
// still of it. Plain on purpose: how it should look is a later step.

import type { Outline } from '../cutout/outliner';
import type { Turned } from '../quarters';
import type { Shown } from './tapPlace';

const BORDER = '#ffd35c';
const BORDER_PIXELS = 3;
/** Darkens everything else, while the person decides. */
const DIM = 0.5;
/** Canvas pixels for every pixel of an outline, for a smooth edge. */
const FINER = 2;
const DIRECTIONS = 16;

export class Highlight {
  constructor(
    private readonly still: HTMLCanvasElement,
    private readonly light: HTMLCanvasElement,
  ) {}

  /** How the screen shows the kept pictures: turned anticlockwise by so much. */
  turn(turned: Turned): void {
    for (const canvas of [this.still, this.light]) canvas.dataset.turned = String(turned);
  }

  /** How the still is on the screen. */
  get shown(): Shown {
    const { width, height, dataset } = this.still;
    return { width, height, turned: Number(dataset.turned ?? 0) as Turned, fills: getComputedStyle(this.still).objectFit !== 'contain' };
  }

  /** Holds this picture in front of the camera, until `clear`. */
  freeze(picture: HTMLCanvasElement, turned: Turned): void {
    this.turn(turned);
    for (const canvas of [this.still, this.light]) canvas.dataset.still = 'true';
    this.still.width = picture.width;
    this.still.height = picture.height;
    this.still.getContext('2d')!.drawImage(picture, 0, 0);
    this.off();
  }

  show(outline: Outline, dim: boolean): void {
    const { light } = this;
    const { mask, width, height } = outline;
    this.move({ dx: 0, dy: 0 });
    if (!mask) return this.off();
    light.width = width * FINER;
    light.height = height * FINER;
    const shape = paper(width, height);
    const pixels = shape.createImageData(width, height);
    mask.forEach((value, i) => { pixels.data[i * 4 + 3] = value; });
    shape.putImageData(pixels, 0, 0);

    const border = paper(light.width, light.height);
    for (let i = 0; i < DIRECTIONS; i++) {
      const angle = (2 * Math.PI * i) / DIRECTIONS;
      border.drawImage(shape.canvas, Math.cos(angle) * BORDER_PIXELS, Math.sin(angle) * BORDER_PIXELS, light.width, light.height);
    }
    border.globalCompositeOperation = 'source-in';
    border.fillStyle = BORDER;
    border.fillRect(0, 0, light.width, light.height);

    const context = light.getContext('2d')!;
    if (dim) {
      context.fillStyle = `rgb(0 0 0 / ${DIM})`;
      context.fillRect(0, 0, light.width, light.height);
    }
    context.drawImage(border.canvas, 0, 0);
    context.globalCompositeOperation = 'destination-out';
    context.drawImage(shape.canvas, 0, 0, light.width, light.height);
    for (const { canvas } of [shape, border]) canvas.width = canvas.height = 0; // iOS frees canvas memory late otherwise.
  }

  /** Slides the light along with the object, in shares of the picture's width. Without a place it goes out until there is one. */
  move(moved: { dx: number; dy: number } | null): void {
    this.light.style.visibility = moved ? 'visible' : 'hidden';
    if (!moved) return;
    const { width, height, clientWidth, clientHeight } = this.light;
    const pixels = width && Math.max(clientWidth / width, clientHeight / height) * width;
    // Along the picture's own sides: the style sheet turns it by `rotate`, which comes after this.
    this.light.style.transform = `translate(${(moved.dx * pixels).toFixed(1)}px, ${(moved.dy * pixels).toFixed(1)}px)`;
  }

  /** Back to the plain camera picture. */
  clear(): void {
    this.still.width = this.still.height = 0;
    for (const canvas of [this.still, this.light]) delete canvas.dataset.still;
    this.off();
  }

  private off(): void {
    this.light.width = this.light.height = 0;
  }
}

function paper(width: number, height: number): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext('2d')!;
}
