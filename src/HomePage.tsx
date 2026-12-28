import { useCallback, useEffect, useRef, useState } from 'react';
import { Construction } from './loading/Construction';
import { ON_HOME_PAGE } from './loading/objects/load';
import { builtByScroll } from './loading/timeline';
import { useObjects } from './loading/useObjects';
import './home.css';

const PAGES = [
  ['/scan', 'Scan'],
  ['/view', 'Open a 3D file'],
  ['/licenses.md', 'Software this uses'],
] as const;

const ScanNow = () => (
  <a className="home-scan" href="/scan">
    <span className="home-glow" />
    Scan now
  </a>
);

/** The first screen leaves room at the bottom, where the next part shows. Scrolling there builds an object. */
export function HomePage() {
  const objects = useObjects(ON_HOME_PAGE);
  const [open, setOpen] = useState(false);
  const below = useRef<HTMLElement>(null);
  const progress = useCallback(() => {
    if (!below.current) return 0;
    const { top, height } = below.current.getBoundingClientRect();
    return builtByScroll(top, height, innerHeight);
  }, []);
  useEffect(() => {
    if (!open) return;
    const stop = new AbortController();
    window.addEventListener('keydown', ({ key }) => key === 'Escape' && setOpen(false), { signal: stop.signal });
    return () => stop.abort();
  }, [open]);
  return (
    <div className="home" data-open={open || undefined}>
      <header className="home-bar">
        <a className="home-mark" href="/" aria-label="Splat Scanner">
          <svg viewBox="-12 -12 24 24" aria-hidden="true">
            {[0, 60, 120].map((turn) => (
              <ellipse key={turn} rx="11" ry="4.3" transform={`rotate(${turn - 90})`} />
            ))}
          </svg>
        </a>
        <button type="button" className="home-menu" aria-label="Menu" aria-expanded={open} aria-controls="pages" onClick={() => setOpen(!open)}>
          <span />
          <span />
        </button>
      </header>
      <nav id="pages" className="home-pages" inert={!open}>
        {PAGES.map(([address, name]) => (
          <a key={address} href={address}>
            {name}
          </a>
        ))}
      </nav>
      <main inert={open}>
        <div className="home-top">
          <div className="home-object">
            <Construction objects={objects.slice(0, 1)} share={0.74} />
          </div>
          <div className="home-words">
            <h1>
              Reconstruct <br />
              Reality
            </h1>
            <p>Create gaussian splats of any objects</p>
            <ScanNow />
          </div>
        </div>
        <section ref={below} className="home-build">
          <div className="home-hold">
            <h2>Gaussian splat anything</h2>
            <div className="home-object">
              <Construction objects={objects.slice(1)} share={0.86} progress={progress} />
            </div>
          </div>
        </section>
        <section className="home-more">
          <p>
            <b>A splat is a soft dot of colour.</b> Thousands of them, each in its place, look like the real thing.
          </p>
          <ul>
            <li>Made on your phone</li>
            <li>Nothing is uploaded</li>
            <li>No account</li>
          </ul>
        </section>
        <div className="home-end">
          <ScanNow />
        </div>
      </main>
    </div>
  );
}
