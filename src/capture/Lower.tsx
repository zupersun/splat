import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react';

/**
 * What the page says and offers, at the bottom of every screen from the first tap to the
 * finished object. There are two sections, for the words and for what is under them. Both keep
 * their place and height when they are empty, so that nothing jumps from one screen to the next.
 */
export function Lower({ words, title, more, children }: { words?: Ref<HTMLDivElement>; title?: string; more?: string; children?: ReactNode }) {
  return (
    <div className="lower">
      <div ref={words} className="lower-words" role="status">
        {title && <p className="lower-title">{title}</p>}
        {more && <p className="lower-more">{more}</p>}
      </div>
      <div className="lower-controls">{children}</div>
    </div>
  );
}

/** Where the Done button will be. `share` goes from 0 to 1. `isLonger` once the line stands for more than before, so that the same share takes less of it. */
export function Line({ share, label, isDim = false, isLonger = false }: { share: number; label: string; isDim?: boolean; isLonger?: boolean }) {
  const percent = Math.round(share * 100);
  return (
    <div className="line" data-dim={isDim || undefined} data-longer={isLonger || undefined} role="progressbar" aria-label={label} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
      <div style={{ width: `${percent}%` }} />
    </div>
  );
}

export const Waiting = () => (
  <div className="waiting" aria-hidden="true">
    <span />
    <span />
    <span />
  </div>
);

export const Pill = ({ isMain = false, ...rest }: { isMain?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) => <button type="button" className={isMain ? 'pill main' : 'pill'} {...rest} />;

export const Close = ({ label, onClick }: { label: string; onClick(): void }) => (
  <button type="button" className="close" aria-label={label} onClick={onClick}>
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M2 2l12 12M14 2L2 14" />
    </svg>
  </button>
);

const PHONE = 'M9.4 2.5h5.2A2.4 2.4 0 0 1 17 4.9v14.2a2.4 2.4 0 0 1-2.4 2.4H9.4A2.4 2.4 0 0 1 7 19.1V4.9a2.4 2.4 0 0 1 2.4-2.4z';
const SIGNS = {
  camera: 'M4 7h3l1.6-2.2h6.8L17 7h3v12H4zM8.6 12.8a3.4 3.4 0 1 0 6.8 0a3.4 3.4 0 1 0-6.8 0M3 3l18 18',
  app: 'M10 5H6.5A1.5 1.5 0 0 0 5 6.5v11A1.5 1.5 0 0 0 6.5 19h11a1.5 1.5 0 0 0 1.5-1.5V14M14 5h5v5M19 5l-8 8',
  update: `${PHONE}M12 15.5v-7M9.2 11.2L12 8.4l2.8 2.8`,
  phone: `${PHONE}M9.8 9.8l4.4 4.4M14.2 9.8l-4.4 4.4`,
  chrome: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M8.4 12a3.6 3.6 0 1 0 7.2 0a3.6 3.6 0 1 0-7.2 0M12 8.4h8.2M8.9 13.8L4.8 6.7M15.1 13.8L11 20.9',
};
/** In the middle of a black screen, when there is no camera to show. */
export const Sign = ({ of }: { of: keyof typeof SIGNS }) => (
  <svg className="sign" viewBox="0 0 24 24" aria-hidden="true">
    <path d={SIGNS[of]} />
  </svg>
);
