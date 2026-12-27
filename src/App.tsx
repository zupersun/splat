import { lazy, Suspense } from 'react';
import { HomePage } from './HomePage';
import { ScanPage } from './capture/ScanPage';

// The 3D library is large, so only the viewer page downloads it.
const ViewPage = lazy(() => import('./viewer/ViewPage'));

// A design to look at, which the published site leaves out.
const LoadingDesign = import.meta.env.MODE === 'production' ? null : lazy(() => import('./loading/LoadingDesign'));

export function App() {
  switch (window.location.pathname.replace(/\/+$/, '')) {
    case '':
      return <HomePage />;
    case '/scan':
      return <ScanPage />;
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
