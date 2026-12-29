import { useEffect, useState } from 'react';
import { loadObject } from './objects/load';

/** The objects that take turns, as far as they have arrived. The list only ever grows. With other `addresses` it begins anew, so they have to stay the same list. */
export function useObjects(addresses: string[]): Float32Array[] {
  const [objects, setObjects] = useState<Float32Array[]>([]);
  useEffect(() => {
    const stop = new AbortController();
    void (async () => {
      // One after the other, so that the first is there as soon as possible.
      for (const address of addresses) {
        const object = await loadObject(address, stop.signal);
        if (!stop.signal.aborted) setObjects((all) => [...all, object]);
      }
    })().catch((error: unknown) => stop.signal.aborted || console.warn(error));
    return () => {
      stop.abort();
      setObjects([]);
    };
  }, [addresses]);
  return objects;
}
