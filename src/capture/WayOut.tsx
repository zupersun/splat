import { useState } from 'react';
import { Pill } from './Lower';

/** An app that opens a browser, or asks whether it may, has done so by now. */
const STUCK_MS = 2000;

/** Opens this page elsewhere, at the address `to`. Without one, or when the app does not let go, the link can be copied. */
export function WayOut({ to, label }: { to?: string; label?: string }) {
  const [state, setState] = useState<'open' | 'copy' | 'copied'>(to ? 'open' : 'copy');
  const open = () => {
    location.href = to!;
    // Nobody hears that an app blocked it. Then the page is simply still there, and nothing asks in front of it.
    setTimeout(() => { if (!document.hidden && document.hasFocus()) setState('copy'); }, STUCK_MS);
  };
  const copy = () => void navigator.clipboard.writeText(location.href).then(() => setState('copied'), () => {});
  return state === 'open' ? <Pill isMain onClick={open}>{label}</Pill> : <Pill isMain onClick={copy}>{state === 'copied' ? 'Link copied' : 'Copy link'}</Pill>;
}
