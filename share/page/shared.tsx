// The page behind a link. The Worker has already put the object's picture into it
// (share/worker/pages.ts), so there is something to see before this runs.

import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../../src/style.css';
import { openFile } from '../../src/viewer/checkFile';
import { SplatViewer } from '../../src/viewer/SplatViewer';
import './shared.css';

interface Shared {
  id: string;
  until: string;
  view?: { start: number[] };
}

const GONE = 'This object is no longer here.';
const DAMAGED = 'This is damaged or not a 3D object, so it was not opened.';
const BUSY = 'This object cannot be opened right now. Try again in a few minutes. If that does not help, too many objects were opened today, and it works again tomorrow.';
const OFFLINE = 'The object did not load. Check your connection, then try again.';

function SharedPage({ id, until, view }: Shared) {
  const [bytes, setBytes] = useState<ArrayBuffer | null>(null);
  const [problem, setProblem] = useState('');
  const [tries, setTries] = useState(0);

  useEffect(() => {
    let current = true;
    setProblem('');
    load(id).then(
      (result) => {
        if (!current) return;
        if (typeof result === 'string') setProblem(result);
        else setBytes(result);
      },
      () => current && setProblem(OFFLINE),
    );
    return () => {
      current = false;
    };
  }, [id, tries]);

  return (
    <>
      {bytes && <SplatViewer name="object.spz" bytes={bytes} view={view} />}
      <footer className="bar bottom">
        {problem && <p role="alert">{problem}</p>}
        {!bytes && !problem && <p role="status">Loading the 3D object…</p>}
        {(problem === BUSY || problem === OFFLINE) && <button onClick={() => setTries((n) => n + 1)}>Try again</button>}
        <p className="small">
          Here until {until} · <a href={`/s/${id}.spz`}>Download</a> · <a href={`/s/${id}/report`} rel="nofollow">Report</a> · <a href="/licenses.md">Software</a>
        </p>
      </footer>
    </>
  );
}

/** The object, or what to tell the person. Files from other people are checked before they are opened. */
async function load(id: string): Promise<ArrayBuffer | string> {
  const page = window as { earlyObject?: Promise<Response> };
  const early = page.earlyObject;
  page.earlyObject = undefined; // Can be read only once. Another try asks again.
  const response = await (early ?? fetch(`/s/${id}.spz`));
  if (response.status === 404) return GONE;
  if (!response.ok) return BUSY;
  const opened = await openFile(new File([await response.arrayBuffer()], 'object.spz'));
  return 'problem' in opened ? DAMAGED : opened.bytes;
}

const root = document.getElementById('root');
if (root) {
  const { id = '', until = '', view } = root.dataset;
  createRoot(root).render(<SharedPage id={id} until={until} view={view ? { start: view.split(',').map(Number) } : undefined} />);
}
