// Only for looking at the design: a phone's screen on a computer, and all of the screen
// on a phone. The published site does not get this page.
import { useState } from 'react';
import { Construction } from './Construction';
import { OBJECTS } from './objects/load';
import { useObjects } from './useObjects';
import './design.css';

export default function LoadingDesign() {
  const objects = useObjects(OBJECTS);
  const [round, setRound] = useState(0);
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
