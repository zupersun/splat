import { useEffect, useRef, useState } from 'react';
import { createViewer, type SplatFile } from './createViewer';

const HELP = 'Drag or use the arrow keys to turn it. Pinch, scroll, or press plus and minus to zoom. Double tap or press Home to go back to the start.';

type Status = 'loading' | 'ready' | 'failed';

interface Props extends SplatFile {
  /** Just the object on a black page, which says for itself that it is opening. */
  onBlack?: boolean;
  /** Once the object is on the screen, or cannot be shown. */
  onOpened?(): void;
  /** Whenever somebody touches it, and when they let go. */
  onHold?(isHeld: boolean): void;
}

export function SplatViewer({ name, bytes, view, reflections, onBlack = false, onOpened, onHold }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const room = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<Status>('loading');
  const [run, setRun] = useState(0);
  const tell = useRef({ onOpened, onHold });
  tell.current = { onOpened, onHold };

  useEffect(() => {
    let current = true;
    setStatus('loading');
    const viewer = createViewer(container.current!, { name, bytes, view, reflections }, () => setRun((n) => n + 1), { room: room.current ?? undefined, onHold: (isHeld) => tell.current.onHold?.(isHeld) });
    const opened = (as: Status) => {
      if (!current) return;
      setStatus(as);
      tell.current.onOpened?.();
    };
    viewer.ready.then(() => opened('ready'), () => opened('failed'));
    return () => {
      current = false;
      tell.current.onHold?.(false);
      viewer.dispose();
    };
  }, [name, bytes, view, reflections, run, onBlack]);

  return (
    <div className="viewer">
      {onBlack && <div ref={room} className="room" />}
      {/* An application, so that screen readers pass the arrow keys on to it. */}
      <div
        className={status === 'ready' ? 'viewer-canvas shown' : 'viewer-canvas'}
        ref={container}
        role="application"
        aria-roledescription="3D object"
        aria-label={`3D object. ${HELP}`}
        tabIndex={0}
      />
      {status === 'loading' && !onBlack && <p className="viewer-note" role="status">Opening…</p>}
      {status === 'failed' && (
        <p className="viewer-note" role="alert">
          This file could not be opened. It may be damaged, or not a 3D splat file.
        </p>
      )}
    </div>
  );
}
