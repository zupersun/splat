import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Mark } from './Mark';
import { noteOpened, wasOpened } from './opened';
import { PageLink } from './PageLink';
import { lastObject } from '../store/lastScans';
import { ScanStore } from '../store/scanStore';
import { address } from '../address';
import './home.css';

/** The logo, the menu, and the page between them. */
export function SiteFrame({ place, canScan, onOpen, children }: { place: string; canScan: boolean; onOpen(place: string): void; children: ReactNode }) {
  /** Where the menu was opened, so that it is closed on every other page. */
  const [openAt, setOpenAt] = useState<string>();
  const open = openAt === place;
  const main = useRef<HTMLElement>(null);
  const shown = useRef(place);
  const [object, setObject] = useState<{ id: number; isNew: boolean }>();
  useEffect(() => {
    // Without storage there is none.
    if (canScan) void ScanStore.open().then(lastObject).then((id) => id !== undefined && setObject({ id, isNew: !wasOpened(id) }), () => {});
  }, [canScan]);
  useEffect(() => {
    if (shown.current === place) return;
    shown.current = place;
    setOpenAt(undefined);
    // Where the keyboard and screen readers go on, as on a page that was just loaded.
    main.current!.focus({ preventScroll: true });
  }, [place]);
  const openObject = ({ id }: { id: number }) => {
    noteOpened(id);
    // The browser's way back may show this page as it was left.
    setObject({ id, isNew: false });
  };
  const go = (to: string) => {
    setOpenAt(undefined);
    onOpen(to === '/' ? '' : to);
  };
  useEffect(() => {
    if (!open) return;
    const stop = new AbortController();
    window.addEventListener('keydown', ({ key }) => key === 'Escape' && setOpenAt(undefined), { signal: stop.signal });
    return () => stop.abort();
  }, [open]);
  return (
    <div className="home" data-open={open || undefined} data-new={object?.isNew || undefined}>
      <header className="home-bar">
        <PageLink className="home-start" to="/" onOpen={go} aria-label="Splat Scanner">
          <Mark />
          Splat
        </PageLink>
        <button type="button" className="home-menu" aria-label={object?.isNew ? 'Menu, with your last object' : 'Menu'} aria-expanded={open} aria-controls="pages" onClick={() => setOpenAt(open ? undefined : place)}>
          <span />
          <span />
          <span />
        </button>
      </header>
      {/* A new one on every page, or the menu would fade out over it. */}
      <nav key={place} id="pages" className="home-pages" inert={!open}>
        {/* The scan page shows what was there before when it is loaded by itself. */}
        {object && <a className="home-last" href={address('/scan')} onClick={() => openObject(object)}>Open last object</a>}
        <PageLink to="/about" onOpen={go}>About</PageLink>
        <PageLink to="/privacy" onOpen={go}>Privacy</PageLink>
      </nav>
      <main ref={main} tabIndex={-1} inert={open}>{children}</main>
    </div>
  );
}
