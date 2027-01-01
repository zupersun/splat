// Tells the published site that a scan was filmed or an object was built, so that there is a total of each. It sends
// nothing but that (server/count.ts). Any other build sends nothing at all. The Privacy page tells people (src/about/words.ts).

import { address } from './address';

export function tally(what: 'scans' | 'objects', isPublished = import.meta.env.MODE === 'production'): void {
  if (!isPublished) return;
  // Nobody has to wait for it, and a phone without a connection is simply not counted.
  void fetch(address(`/count/${what}`), { method: 'POST', keepalive: true, credentials: 'omit' }).catch(() => {});
}
