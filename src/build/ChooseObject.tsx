import type { MouseEvent } from 'react';
import type { Outline } from '../cutout/cutOutObject';
import { CutPicture } from './CutPicture';

interface Props {
  pictures: Blob[];
  /** Number of the picture to show. */
  picture: number;
  /** What is picked in this picture, if anything. */
  outline?: Outline;
  problem?: string;
  /** Finding out what was tapped. */
  looking?: boolean;
  onPicture(picture: number): void;
  onChoose(place: { x: number; y: number }): void;
  /** Leaves everything as it was. Missing when there is nothing to go back to. */
  onBack?(): void;
  /** Missing when that would not help. */
  onFilmMore?(): void;
  onScanAgain(): void;
}

/**
 * Where the picture in a button was tapped, in shares of its width and height.
 * Null beside it, because the button is wider. From the keyboard there is no
 * place, so the middle has to do.
 */
export function placeOf({ detail, clientX, clientY, currentTarget }: MouseEvent): { x: number; y: number } | null {
  if (detail === 0) return { x: 0.5, y: 0.5 };
  const box = currentTarget.querySelector('.cut-picture')!.getBoundingClientRect();
  const [x, y] = [(clientX - box.left) / box.width, (clientY - box.top) / box.height];
  return x >= 0 && y >= 0 && x <= 1 && y <= 1 ? { x, y } : null;
}

/** For when the tap during the scan picked the wrong thing, or there was none. */
export function ChooseObject({ pictures, picture, outline, problem, looking, onPicture, onChoose, onBack, onFilmMore, onScanAgain }: Props) {
  const choose = (event: MouseEvent) => {
    const place = placeOf(event);
    if (place) onChoose(place);
  };
  const step = Math.max(1, Math.round(pictures.length / 8));
  return (
    <section className="page">
      <h1>Tap the object</h1>
      {outline && <p>What you picked is lit. Tap another object, a part that is missing, or something extra that is lit.</p>}
      {problem && <p role="alert">{problem}</p>}
      <button className="picture-button" onClick={choose} disabled={looking}>
        <CutPicture picture={pictures[picture]} outline={outline} label="A picture from your scan. Tap the object in it." />
      </button>
      {looking && <p role="status">Looking…</p>}
      <button className="button" onClick={() => onPicture((picture + step) % pictures.length)} disabled={looking}>
        Show another picture
      </button>
      {onBack && (
        <button className="button" onClick={onBack}>
          Back
        </button>
      )}
      {onFilmMore && (
        <button className="button" onClick={onFilmMore}>
          Film more
        </button>
      )}
      <button className="button" onClick={onScanAgain}>
        Scan again
      </button>
    </section>
  );
}
