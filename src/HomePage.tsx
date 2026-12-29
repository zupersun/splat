import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';
import { Backlight } from './Backlight';
import { Mark } from './Mark';
import { Construction } from './loading/Construction';
import { LATER_ON_HOME_PAGE, ON_HOME_PAGE } from './loading/objects/load';
import { builtByScroll } from './loading/timeline';
import { useObjects } from './loading/useObjects';
import { askForScan } from './permissions';
import { tools } from './scanTools';
import './home.css';

const NOTHING_YET: string[] = [];
const PAGES = [
  ['/scan', 'Scan'],
  ['/view', 'Open a 3D file'],
  ['/licenses.md', 'Software this uses'],
] as const;

/** The first screen leaves room at the bottom, where the next part shows. Scrolling there builds an object. */
export function HomePage({ canScan, onScan }: { canScan: boolean; onScan(asked?: Promise<void>): void }) {
  const objects = useObjects(ON_HOME_PAGE);
  const [isReady, setReady] = useState(false);
  const later = useObjects(isReady ? LATER_ON_HOME_PAGE : NOTHING_YET);
  const atTheTop = [...objects.slice(0, 1), ...later];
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
    if (!isShown) return;
    if (!canScan) return setReady(true);
    tools.fetch();
    // On a weak signal another object would hold up what somebody waits for after "Scan now".
    void tools.settled().then(() => setReady(true));
  }, [isShown, canScan]);
  /** The iPhone's first question comes straight from this tap. If the tools did not arrive, the scan page says so. */
  const scan = (event: MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onScan(canScan ? askForScan() : undefined);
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
            <Construction objects={atTheTop} share={0.74} />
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
