import { useEffect, useState } from 'react';
import { Construction } from './loading/Construction';
import { ON_HOME_PAGE } from './loading/objects/load';
import { useObjects } from './loading/useObjects';
import './home.css';

const PAGES = [
  ['/scan', 'Scan'],
  ['/view', 'Open a 3D file'],
  ['/licenses.md', 'Software this uses'],
] as const;

/** Fits on one screen and does not scroll. The object can be turned. */
export function HomePage() {
  const objects = useObjects(ON_HOME_PAGE);
  const [open, setOpen] = useState(false);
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
        <div className="home-object">
          <Construction objects={objects} share={0.74} />
        </div>
        <div className="home-words">
          <h1>
            Reality <br />
            Reconstructed
          </h1>
          <p>3D scans, made on your phone</p>
          <a className="home-scan" href="/scan">
            Scan now
          </a>
        </div>
      </main>
    </div>
  );
}
