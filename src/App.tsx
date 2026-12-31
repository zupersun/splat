import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { HomePage } from './HomePage';
import { CantScan } from './capture/CantScan';
import { ScanPage } from './capture/ScanPage';
import { Guide } from './guide/Guide';
import { useObstacle } from './obstacle';
import { askForScan } from './permissions';

const AboutPage = lazy(() => import('./about/AboutPage'));
const PrivacyPage = lazy(() => import('./about/PrivacyPage'));

/** A computer can film too, which helps to try things out. So there only "Scan now" shows what everybody gets on one. */
const isPublished = import.meta.env.MODE === 'production';

// For trying things out: any 3D file, and the objects of the home page. The published site leaves them out.
const ViewPage = import.meta.env.MODE === 'production' ? null : lazy(() => import('./viewer/ViewPage'));
const LoadingDesign = import.meta.env.MODE === 'production' ? null : lazy(() => import('./loading/LoadingDesign'));

const pathNow = () => window.location.pathname.replace(/\/+$/, '');

export function App() {
  /** `isWithin` when the person came from the home page without the page being loaded again. Then the guide comes first, and `asked` is what its last tap asked for. */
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
  const toScan = () => {
    window.history.pushState(null, '', '/scan');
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

  switch (path) {
    case '':
      return <HomePage canScan={!obstacle} onScan={toScan} />;
    case '/scan':
      if (obstacle && (obstacle !== 'computer' || isWithin || isPublished)) return <CantScan why={obstacle} onBack={isWithin ? toHome : () => window.location.assign('/')} />;
      if (isWithin && !asked) return <Guide onBegin={begin} onBack={toHome} />;
      return <ScanPage asked={asked} onHome={isWithin ? toHome : undefined} />;
    case '/about':
      return <Suspense><AboutPage canScan={!obstacle} /></Suspense>;
    case '/privacy':
      return <Suspense><PrivacyPage canScan={!obstacle} /></Suspense>;
    case '/view':
      if (ViewPage) return <Suspense><ViewPage /></Suspense>;
      return <NotFound />;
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
    <a className="button" href="/">
      Go to the start
    </a>
  </main>
);
