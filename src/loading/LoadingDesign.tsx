// Only for looking at the design: a phone's screen on a computer, and all of the screen
// on a phone. The published site does not get this page.
import { useEffect, useState } from 'react';
import { Construction } from './Construction';
import { loadObject, OBJECTS } from './objects/load';
import './design.css';

export default function LoadingDesign() {
  const [objects, setObjects] = useState<Float32Array[]>([]);
  const [round, setRound] = useState(0);
  useEffect(() => {
    const stop = new AbortController();
    void (async () => {
      // One after the other, so that the first is there as soon as possible.
      for (const address of OBJECTS) {
        const object = await loadObject(address, stop.signal);
        if (!stop.signal.aborted) setObjects((all) => [...all, object]);
      }
    })().catch((error: unknown) => stop.signal.aborted || console.warn(error));
    return () => {
      stop.abort();
      setObjects([]);
    };
  }, []);
  return (
    <div className="design">
      <main className="design-phone">
        <Construction key={round} objects={objects} />
      </main>
      <nav>
        <button type="button" onClick={() => setRound(round + 1)}>
          Start again
        </button>
      </nav>
    </div>
  );
}
