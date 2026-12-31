// A trial: whether shiny objects show the room as it was filmed. The address says so, with ?shine=1
// or ?shine=0, and &lamps=0.3 lets the viewer's own lamps shine on what was filmed as well, that much.
// Visitors see nothing of it.

const KEY = 'shine';

export interface Shine {
  shown: boolean;
  lamps: number;
}

/** What the address asks for, or did before the page changed its address or loaded again. */
export function askedFor(address: string): Shine {
  const read = (options: URLSearchParams) => ({ shown: options.get('shine') === '1', lamps: Math.max(0, Math.min(1, Number(options.get('lamps')) || 0)) });
  const options = new URLSearchParams(address);
  try {
    if (options.has('shine')) sessionStorage.setItem(KEY, address);
    return read(options.has('shine') ? options : new URLSearchParams(sessionStorage.getItem(KEY) ?? ''));
  } catch {
    return read(options);
  }
}

/** The published site takes no notice of the address: a link could switch it on for others. */
export const shine: Shine = import.meta.env.MODE === 'production' ? { shown: false, lamps: 0 } : askedFor(globalThis.location?.search ?? '');
