import { useEffect, useRef } from 'react';
import type { Outline } from '../cutout/cutOutObject';

/** How bright everything but the object is. */
const DIMMED = 0.25;
const LONGEST_SIDE = 640;

interface Props {
  picture: Blob;
  /** Without one, the whole picture is shown. */
  outline?: Outline;
  label: string;
}

/** A picture of the scan with everything but the object dimmed. */
export function CutPicture({ picture, outline, label }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let current = true;
    void createImageBitmap(picture).then((image) => {
      if (current && canvas.current) draw(canvas.current, image, outline?.mask ?? null);
      image.close();
    }, () => {}); // The page works without it.
    return () => {
      current = false;
    };
  }, [picture, outline]);
  return <canvas className="cut-picture" ref={canvas} role="img" aria-label={label} />;
}

function draw(canvas: HTMLCanvasElement, image: ImageBitmap, mask: Uint8Array | null): void {
  const scale = Math.min(1, LONGEST_SIDE / Math.max(image.width, image.height));
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  const context = canvas.getContext('2d')!;
  if (mask) {
    const size = maskSize(mask.length, image.width / image.height);
    const pixels = new ImageData(size.width, size.height);
    mask.forEach((v, i) => (pixels.data[i * 4 + 3] = v));
    const small = document.createElement('canvas');
    small.width = size.width;
    small.height = size.height;
    small.getContext('2d')!.putImageData(pixels, 0, 0);
    context.drawImage(small, 0, 0, canvas.width, canvas.height);
    context.globalCompositeOperation = 'source-in';
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    context.globalCompositeOperation = 'destination-over';
    context.fillStyle = `rgb(0 0 0 / ${1 - DIMMED})`;
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
}

/** An outline has its picture's proportions, so its width follows from how many pixels it has. */
export function maskSize(pixels: number, proportion: number): { width: number; height: number } {
  const width = Math.round(Math.sqrt(pixels * proportion));
  return { width, height: Math.round(pixels / width) };
}
