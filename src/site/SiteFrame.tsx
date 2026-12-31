import { useEffect, useState, type ReactNode } from 'react';
import { Mark } from './Mark';
import { hasLastObject } from '../store/lastScans';
import { ScanStore } from '../store/scanStore';
import { address } from '../address';
import './home.css';

/** The logo, the menu, and the page between them. */
export function SiteFrame({ canScan, children }: { canScan: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [hasObject, setHasObject] = useState(false);
  useEffect(() => {
    // Without storage there is none.
    if (canScan) void ScanStore.open().then(hasLastObject).then(setHasObject, () => {});
  }, [canScan]);
  useEffect(() => {
    if (!open) return;
    const stop = new AbortController();
    window.addEventListener('keydown', ({ key }) => key === 'Escape' && setOpen(false), { signal: stop.signal });
    return () => stop.abort();
  }, [open]);
  return (
    <div className="home" data-open={open || undefined}>
      <header className="home-bar">
        <a className="home-start" href={address('/')} aria-label="Splat Scanner">
          <Mark />
          Splat
        </a>
        <button type="button" className="home-menu" aria-label="Menu" aria-expanded={open} aria-controls="pages" onClick={() => setOpen(!open)}>
          <span />
          <span />
          <span />
        </button>
      </header>
      <nav id="pages" className="home-pages" inert={!open}>
        {/* The scan page shows what was there before when it is loaded by itself. */}
        {hasObject && <a href={address('/scan')}>Open last object</a>}
        <a href={address('/about')}>About</a>
        <a href={address('/privacy')}>Privacy</a>
      </nav>
      <main inert={open}>{children}</main>
    </div>
  );
}
