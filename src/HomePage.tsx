import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';
import { Backlight } from './Backlight';
import { askForMotion } from './capture/motion';
import { Construction } from './loading/Construction';
import { ON_HOME_PAGE } from './loading/objects/load';
import { builtByScroll } from './loading/timeline';
import { useObjects } from './loading/useObjects';
import { tools } from './scanTools';
import './home.css';

const PAGES = [
  ['/scan', 'Scan'],
  ['/view', 'Open a 3D file'],
  ['/licenses.md', 'Software this uses'],
] as const;

/** Stands in until Jasper has a logo. The bar and the button at the end both show it. */
const Mark = () => (
  <svg className="home-mark" viewBox="-12 -12 24 24" aria-hidden="true">
    {[0, 60, 120].map((turn) => (
      <ellipse key={turn} rx="11" ry="4.3" transform={`rotate(${turn - 90})`} />
    ))}
  </svg>
);

/** The first screen leaves room at the bottom, where the next part shows. Scrolling there builds an object. */
export function HomePage({ canScan, onScan }: { canScan: boolean; onScan(asked?: Promise<void>): void }) {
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
  // What a scan needs comes while people look around here, but not before the first object is there.
  const isShown = objects.length > 0;
  useEffect(() => {
    if (isShown && canScan) tools.fetch();
  }, [isShown, canScan]);
  /** The iPhone's first question comes straight from this tap. Without the tools the link does what links do, and the new page tries again. */
  const scan = (event: MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || tools.isMissing) return;
    event.preventDefault();
    onScan(canScan ? askForMotion() : undefined);
  };
  return (
    <div className="home" data-open={open || undefined}>
      <header className="home-bar">
        <a className="home-start" href="/" aria-label="Splat Scanner">
          <Mark />
        </a>
        <button type="button" className="home-menu" aria-label="Menu" aria-expanded={open} aria-controls="pages" onClick={() => setOpen(!open)}>
          <span />
          <span />
        </button>
      </header>
      <nav id="pages" className="home-pages" inert={!open}>
        {PAGES.map(([address, name]) => (
          <a key={address} href={address} onClick={address === '/scan' ? scan : undefined}>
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
            <a className="home-scan" href="/scan" onClick={scan}>
              <span className="home-glow" />
              Scan now
            </a>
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
            <b>Splat recreates your favourite objects.</b> Share what you love with others.
          </p>
          <ul>
            <li>Made on your phone</li>
            <li>Nothing is uploaded</li>
            <li>No account</li>
          </ul>
        </section>
        <div className="home-end">
          <a className="home-try" href="/scan" onClick={scan}>
            Try{' '}
            <span>
              <Backlight />
              <Mark />
              Splat
            </span>
          </a>
        </div>
      </main>
    </div>
  );
}
