import { lazy, Suspense } from 'react';
import { HomePage } from './HomePage';
import { ScanPage } from './capture/ScanPage';

// The 3D library is large, so only the viewer page downloads it.
const ViewPage = lazy(() => import('./viewer/ViewPage'));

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
