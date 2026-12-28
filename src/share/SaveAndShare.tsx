import { useEffect, useRef, useState } from 'react';
import { phoneLog } from '../phoneLog';
import type { SplatFile } from '../viewer/createViewer';
import { makeUsdz } from '../usdz/makeUsdz';
import { isApple } from './apple';
import { giveFile, hasShareSheet } from './giveFile';

type ObjectState = { name: 'none' | 'making' | 'problem' | 'not ours' } | { name: 'ready'; file: File };

interface Props {
  file: SplatFile;
}

/**
 * The button on a finished object, and what it opens: the 3D object as a file for
 * Apple devices. It is made first and offered in a button after that, because
 * phones open their share sheet only straight from a tap. Other devices only get told. For another object, give it another `key`.
 */
export function SaveAndShare({ file }: Props) {
  const sheet = useRef<HTMLDialogElement>(null);
  const leaving = useRef(new AbortController());
  const [object, setObject] = useState<ObjectState>({ name: 'none' });

  useEffect(() => {
    leaving.current = new AbortController();
    return () => leaving.current.abort();
  }, []);

  const makeObject = async () => {
    if (object.name !== 'none' && object.name !== 'problem') return;
    const { signal } = leaving.current;
    setObject({ name: 'making' });
    const started = performance.now();
    try {
      const made = await makeUsdz(file.bytes, signal);
      if (!made) {
        if (!signal.aborted) setObject({ name: 'not ours' });
        return;
      }
      phoneLog(`file for Apple devices: ${made.size} bytes after ${Math.round(performance.now() - started)} ms`);
      if (!signal.aborted) setObject({ name: 'ready', file: new File([made], `${nameOf(file)}.usdz`, { type: made.type }) });
    } catch (error) {
      phoneLog('no file for Apple devices:', String(error));
      if (!signal.aborted) setObject({ name: 'problem' });
    }
  };

  const open = () => {
    sheet.current?.showModal();
    if (isApple()) void makeObject();
  };

  if (!isApple()) {
    return (
      <>
        <button onClick={open}>Save or share</button>
        <dialog ref={sheet} className="sheet" aria-label="Save or share">
          <p>Saving works on iPhones, iPads and Macs only. You can look at your object here.</p>
          <button className="button quiet" onClick={() => sheet.current?.close()}>
            Close
          </button>
        </dialog>
      </>
    );
  }

  return (
    <>
      <button onClick={open}>Save or share</button>
      <dialog ref={sheet} className="sheet" aria-label="Save or share">
        <section>
          {object.name === 'ready' ? (
            <button className="button" onClick={() => void giveFile(object.file)}>
              {hasShareSheet() ? 'Send or save the 3D object' : 'Save the 3D object'}
            </button>
          ) : object.name === 'not ours' ? (
            <p>This was not scanned here, so it cannot be saved as a 3D object.</p>
          ) : (
            <button className="button" disabled={object.name !== 'problem'} onClick={() => void makeObject()}>
              {object.name === 'problem' ? 'Try the 3D object again' : 'Getting the 3D object ready…'}
            </button>
          )}
          {object.name === 'problem' && <p role="alert">The 3D object could not be made.</p>}
        </section>
        <button className="button quiet" onClick={() => sheet.current?.close()}>
          Close
        </button>
      </dialog>
    </>
  );
}

const nameOf = ({ name }: SplatFile) => name.replace(/\.[^.]*$/, '') || 'object';
