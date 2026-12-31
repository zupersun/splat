import { useEffect, useRef } from 'react';
import type { Outline } from '../cutout/cutOutObject';
import { turnSize, type Turned } from '../device/quarters';

/** How bright everything but the object is. */
const DIMMED = 0.25;
const LONGEST_SIDE = 640;

interface Props {
  picture: Blob;
  /** Without one, the whole picture is shown. */
  outline?: Outline;
  /** How far anticlockwise to show it, to have it as it was on the screen. */
  turned?: Turned;
  label: string;
}

/** A picture of the scan with everything but the object dimmed. */
export function CutPicture({ picture, outline, turned = 0, label }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let current = true;
    void createImageBitmap(picture).then((image) => {
      if (current && canvas.current) draw(canvas.current, image, outline?.mask ?? null, turned);
      image.close();
    }, () => {}); // The page works without it.
    return () => {
      current = false;
    };
  }, [picture, outline, turned]);
  return <canvas className="cut-picture" ref={canvas} role="img" aria-label={label} />;
}

function draw(canvas: HTMLCanvasElement, image: ImageBitmap, mask: Uint8Array | null, turned: Turned): void {
  const scale = Math.min(1, LONGEST_SIDE / Math.max(image.width, image.height));
  const [width, height] = [Math.round(image.width * scale), Math.round(image.height * scale)];
  Object.assign(canvas, turnSize({ width, height }, turned));
  const context = canvas.getContext('2d')!;
  context.translate(canvas.width / 2, canvas.height / 2);
  context.rotate((-turned * Math.PI) / 180);
  context.translate(-width / 2, -height / 2);
  if (mask) {
    const size = maskSize(mask.length, image.width / image.height);
    const pixels = new ImageData(size.width, size.height);
    mask.forEach((v, i) => (pixels.data[i * 4 + 3] = v));
    const small = document.createElement('canvas');
    small.width = size.width;
    small.height = size.height;
    small.getContext('2d')!.putImageData(pixels, 0, 0);
    context.drawImage(small, 0, 0, width, height);
    context.globalCompositeOperation = 'source-in';
    context.drawImage(image, 0, 0, width, height);
    context.globalCompositeOperation = 'destination-over';
    context.fillStyle = `rgb(0 0 0 / ${1 - DIMMED})`;
    context.fillRect(0, 0, width, height);
  }
  context.drawImage(image, 0, 0, width, height);
}

/** An outline has its picture's proportions, so its width follows from how many pixels it has. */
export function maskSize(pixels: number, proportion: number): { width: number; height: number } {
  const width = Math.round(Math.sqrt(pixels * proportion));
  return { width, height: Math.round(pixels / width) };
}
