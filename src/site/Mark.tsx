import { PageLink } from './PageLink';

const AROUND = [0, 60, 120, 180, 240, 300];

/** The logo: seven splats on a ball, where the outer ones look flatter because they face away. `public/icon.svg` is the same drawing. */
export const Mark = () => (
  <svg className="home-mark" viewBox="-12 -12 24 24" aria-hidden="true">
    <circle r="3.8" />
    {AROUND.map((turn) => (
      <ellipse key={turn} cy="-8.8" rx="3.8" ry="2.3" transform={`rotate(${turn})`} />
    ))}
  </svg>
);

/** In the same place as on the home page, and goes there. */
export const HomeMark = ({ onHome }: { onHome(): void }) => (
  <PageLink className="home-start to-home" to="/" onOpen={onHome} aria-label="Splat Scanner, home page" draggable={false}>
    <Mark />
    Splat
  </PageLink>
);
