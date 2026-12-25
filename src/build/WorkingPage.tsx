import type { ReactNode } from 'react';
import type { Handover } from './handover';
import type { BuildStep } from './overallProgress';

const STEP_TEXT: Record<BuildStep, string> = {
  loading: 'Getting the tools ready',
  finding: 'Finding the object',
  following: 'Cutting it out of every picture',
  reading: 'Looking for landmarks in the room',
  placing: 'Working out where each picture was taken',
  shaping: 'Measuring its shape',
  joining: 'Fitting its sides together',
  finishing: 'Painting it',
};

/** What came of the last tap to correct the outline. */
export type Fixing = 'looking' | 'refused' | undefined;
export const FIX_TEXT = (fixing: Fixing) =>
  fixing === 'looking' ? 'Looking at that spot…' : fixing === 'refused' ? 'That tap made no difference. Try another spot.' : 'Is a part missing, or something extra bright? Tap it.';

/** Without `children`, it shows what was handed over, exactly as it looked. A button that cannot do anything yet says so. */
export function WorkingPage({ fraction, step, note, light, still, children, onWrong, onFilmMore, onBack }: Handover & { children?: ReactNode; onWrong?(): void; onFilmMore?(): void; onBack?(): void }) {
  const percent = Math.round(fraction * 100);
  return (
    <section className="page">
      <h1>Building your object</h1>
      {note && <p>{note}</p>}
      {children ??
        (still && (
          <>
            <span className="picture-button">
              <img className="cut-picture" src={still} alt="The object as it was cut out of a picture" />
            </span>
            <p>{FIX_TEXT(undefined)}</p>
          </>
        ))}
      <div className="progress" role="progressbar" aria-label="Progress" aria-valuenow={percent} aria-valuemax={100}>
        <div className="progress-fill" style={{ width: `${percent}%` }} />
      </div>
      <p role="status">
        {STEP_TEXT[step]} · {percent}%
      </p>
      <p>Keep this page open. Everything happens on this phone, so nothing is uploaded.</p>
      {light && <p>Using less memory this time, so the result will be a little rougher.</p>}
      {(onWrong || (still && !children)) && (
        <button className="button" onClick={onWrong} disabled={!onWrong}>
          That is not the object
        </button>
      )}
      {(onFilmMore || (still && !children)) && (
        <button className="button" onClick={onFilmMore} disabled={!onFilmMore}>
          Film more
        </button>
      )}
      {onBack && (
        <button className="button" onClick={onBack}>
          Back to the last object
        </button>
      )}
    </section>
  );
}
