import { useEffect, useRef, useState, type DragEvent } from 'react';
import { SaveAndShare } from '../share/SaveAndShare';
import { SplatViewer } from './SplatViewer';
import { openFile } from './checkFile';
import type { SplatFile, Viewer } from './createViewer';

const SAMPLE = '/examples/mug.spz';

export default function ViewPage() {
  const [file, setFile] = useState<SplatFile | null>(null);
  /** Which file that is, counted up. */
  const [shown, setShown] = useState(0);
  const [error, setError] = useState('');
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const [bare, setBare] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  /** Files opened so far. A slow one must not replace a later one. */
  const turns = useRef(0);

  useEffect(() => {
    let current = true;
    fetch(SAMPLE)
      .then((response) => {
        if (!response.ok) throw new Error(String(response.status));
        return response.arrayBuffer();
      })
      .then(
        (bytes) => current && setFile((chosen) => chosen ?? { name: 'mug.spz', bytes }),
        () => current && setError('The example did not load. You can still open a file.'),
      );
    return () => {
      current = false;
    };
  }, []);

  const open = async (chosen: File | undefined) => {
    if (!chosen) return;
    const turn = ++turns.current;
    setError('');
    try {
      const opened = await openFile(chosen);
      if (turn !== turns.current) return;
      if ('problem' in opened) setError(opened.problem);
      else {
        setFile({ name: chosen.name, bytes: opened.bytes });
        setShown(turn);
      }
    } catch {
      if (turn === turns.current) setError('That file could not be read.');
    }
  };

  const drop = (event: DragEvent) => {
    event.preventDefault();
    void open(event.dataTransfer.files[0]);
  };

  return (
    <main className="stage" onDragOver={(event) => event.preventDefault()} onDrop={drop}>
      {file && <SplatViewer {...file} onViewer={setViewer} />}
      {bare ? (
        <button className="corner" aria-label="Show controls" onClick={() => setBare(false)}>
          ✕
        </button>
      ) : (
        <>
          <header className="bar top">
            <a href="/">Back</a>
            <span>{file?.name}</span>
          </header>
          <footer className="bar bottom">
            {error && <p role="alert">{error}</p>}
            <button onClick={() => picker.current?.click()}>Open a file</button>
            <button onClick={() => setBare(true)}>Fullscreen</button>
            {file && <SaveAndShare key={shown} file={file} viewer={viewer} />}
            {/* No `accept`: iPhones grey out file types they do not recognise, including .spz. */}
            <input
              ref={picker}
              type="file"
              hidden
              onChange={(event) => {
                void open(event.target.files?.[0]);
                event.target.value = '';
              }}
            />
          </footer>
        </>
      )}
    </main>
  );
}
