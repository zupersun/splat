import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { HomePage } from './HomePage';
import { CantScan } from './capture/CantScan';
import { ScanPage } from './capture/ScanPage';
import { useObstacle } from './obstacle';

// The 3D library is large, so only the viewer page downloads it.
const ViewPage = lazy(() => import('./viewer/ViewPage'));

// A design to look at, which the published site leaves out.
const LoadingDesign = import.meta.env.MODE === 'production' ? null : lazy(() => import('./loading/LoadingDesign'));

/** A computer can film too, which helps to try things out. So there only "Scan now" shows what everybody gets on one. */
const isPublished = import.meta.env.MODE === 'production';

const pathNow = () => window.location.pathname.replace(/\/+$/, '');

export function App() {
  /** `isWithin` when the person came from the home page without the page being loaded again. `asked` is what that tap asked for. */
  const [{ path, asked, isWithin }, setPage] = useState<{ path: string; asked?: Promise<void>; isWithin?: boolean }>(() => ({ path: pathNow() }));
  const obstacle = useObstacle();
  const isGoingHome = useRef(false);
  useEffect(() => {
    const moved = () => {
      // The browser's own way back may come in the middle of a scan. Loading the page again leaves that in storage, to go on with.
      if (!isGoingHome.current) return window.location.reload();
      isGoingHome.current = false;
      setPage({ path: pathNow() });
    };
    window.addEventListener('popstate', moved);
    return () => window.removeEventListener('popstate', moved);
  }, []);
  /** Within the page, because an iPhone only asks its questions straight from a tap, and a new page has had none. */
  const toScan = (asked?: Promise<void>) => {
    window.history.pushState(null, '', '/scan');
    window.scrollTo(0, 0);
    setPage({ path: '/scan', asked, isWithin: true });
  };
  /** Without loading the page again, or an iPhone would ask for the camera again too. */
  const toHome = () => {
    isGoingHome.current = true;
    window.history.back();
  };

  switch (path) {
    case '':
      return <HomePage canScan={!obstacle} onScan={toScan} />;
    case '/scan':
      if (obstacle && (obstacle !== 'computer' || isWithin || isPublished)) return <CantScan why={obstacle} onBack={isWithin ? toHome : () => window.location.assign('/')} />;
      return <ScanPage asked={asked} onHome={isWithin ? toHome : undefined} />;
    case '/view':
      return (
        <Suspense fallback={<main className="page">Loading viewer…</main>}>
          <ViewPage />
        </Suspense>
      );
    case '/loading':
      if (LoadingDesign) return <Suspense><LoadingDesign /></Suspense>;
    // falls through
    default:
      return (
        <main className="page">
          <h1>Page not found</h1>
          <a className="button" href="/">
            Go to the start
          </a>
        </main>
      );
  }
}
