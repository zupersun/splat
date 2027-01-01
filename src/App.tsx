import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { address, placeNow } from './address';
import { CantScan } from './capture/CantScan';
import { ScanPage } from './capture/ScanPage';
import { Guide } from './guide/Guide';
import { isInSite, Site } from './site/Site';
import { useObstacle } from './device/obstacle';
import { askForScan } from './device/permissions';

/** A computer can film too, which helps to try things out. So there only "Scan now" shows what everybody gets on one. */
const isPublished = import.meta.env.MODE === 'production';

// For trying things out: the objects of the home page. The published site leaves it out.
const LoadingDesign = import.meta.env.MODE === 'production' ? null : lazy(() => import('./loading/LoadingDesign'));

export function App() {
  /** `isWithin` when the person came from the home page without the page being loaded again. Then the guide comes first, and `asked` is what its last tap asked for. */
  const [{ path, asked, isWithin }, setPage] = useState<{ path: string; asked?: Promise<void>; isWithin?: boolean }>(() => ({ path: placeNow() }));
  const obstacle = useObstacle();
  const isGoingHome = useRef(false);
  const shown = useRef(path);
  shown.current = path;
  useEffect(() => {
    const moved = () => {
      const place = placeNow();
      // The browser's own way back may come in the middle of a scan. Loading the page again leaves that in storage, to go on with.
      if (!isGoingHome.current && !(isInSite(shown.current) && isInSite(place))) return window.location.reload();
      isGoingHome.current = false;
      setPage({ path: place });
    };
    window.addEventListener('popstate', moved);
    return () => window.removeEventListener('popstate', moved);
  }, []);
  /** Between the home page, About and Privacy. */
  const open = (place: string) => {
    if (place !== placeNow()) window.history.pushState(null, '', address(place || '/'));
    window.scrollTo(0, 0);
    setPage({ path: place });
  };
  /** Within the page, because an iPhone only asks its questions straight from a tap, and a new page has had none. */
  const toScan = () => {
    window.history.pushState(null, '', address('/scan'));
    window.scrollTo(0, 0);
    setPage({ path: '/scan', isWithin: true });
  };
  /** The iPhone's first question comes straight from this tap. If the tools did not arrive, the scan page says so. */
  const begin = () => setPage({ path: '/scan', asked: askForScan(), isWithin: true });
  /** Without loading the page again, or an iPhone would ask for the camera again too. */
  const toHome = () => {
    isGoingHome.current = true;
    window.history.back();
  };

  if (isInSite(path)) return <Site place={path} canScan={!obstacle} onOpen={open} onScan={toScan} />;
  switch (path) {
    case '/scan':
      if (obstacle && (obstacle !== 'computer' || isWithin || isPublished)) return <CantScan why={obstacle} onBack={isWithin ? toHome : () => window.location.assign(address('/'))} />;
      if (isWithin && !asked) return <Guide onBegin={begin} onBack={toHome} />;
      return <ScanPage asked={asked} onHome={isWithin ? toHome : undefined} />;
    case '/loading':
      if (LoadingDesign) return <Suspense><LoadingDesign /></Suspense>;
      return <NotFound />;
    default:
      return <NotFound />;
  }
}

const NotFound = () => (
  <main className="page">
    <h1>Page not found</h1>
    <a className="button" href={address('/')}>
      Go to the start
    </a>
  </main>
);
