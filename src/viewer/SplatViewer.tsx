import { useEffect, useRef, useState } from 'react';
import { createViewer, type SplatFile, type Viewer } from './createViewer';

const HELP = 'Drag or use the arrow keys to turn it. Pinch, scroll, or press plus and minus to zoom. Double tap or press Home to go back to the start.';

interface Props extends SplatFile {
  /** Gets the viewer once the object is on screen, and null when it is gone. */
  onViewer?(viewer: Viewer | null): void;
}

export function SplatViewer({ name, bytes, view, onViewer }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [run, setRun] = useState(0);

  useEffect(() => {
    let current = true;
    setStatus('loading');
    const viewer = createViewer(container.current!, { name, bytes, view }, () => setRun((n) => n + 1));
    viewer.ready.then(
      () => {
        if (!current) return;
        setStatus('ready');
        onViewer?.(viewer);
      },
      () => current && setStatus('failed'),
    );
    return () => {
      current = false;
      onViewer?.(null);
      viewer.dispose();
    };
  }, [name, bytes, view, run, onViewer]);

  return (
    <div className="viewer">
      {/* An application, so that screen readers pass the arrow keys on to it. */}
      <div
        className={status === 'ready' ? 'viewer-canvas shown' : 'viewer-canvas'}
        ref={container}
        role="application"
        aria-roledescription="3D object"
        aria-label={`3D object. ${HELP}`}
        tabIndex={0}
      />
      {status === 'loading' && <p className="viewer-note" role="status">Opening…</p>}
      {status === 'failed' && (
        <p className="viewer-note" role="alert">
          This file could not be opened. It may be damaged, or not a 3D splat file.
        </p>
      )}
    </div>
  );
}
