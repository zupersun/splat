import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { ErrorBoundary } from './ErrorBoundary';
import { loadAgainIfSlow } from './pageSpeed';
import { watchPhone } from './phoneLog';
import './style.css';

watchPhone();
if (!loadAgainIfSlow()) {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </StrictMode>,
  );
}
