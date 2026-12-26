import { useEffect, useRef, useState } from 'react';
import { keepAwake } from '../keepAwake';
import { phoneLog } from '../phoneLog';
import type { SplatFile, Viewer } from '../viewer/createViewer';
import { makeUsdz } from '../usdz/makeUsdz';
import { isApple } from './apple';
import { giveFile, hasShareSheet } from './giveFile';
import { makeVideo, videoFormat } from './pictures';

type VideoState = { name: 'none' } | { name: 'filming' } | { name: 'ready'; file: File } | { name: 'problem' };

type ObjectState = { name: 'none' | 'making' | 'problem' | 'not ours' } | { name: 'ready'; file: File };

interface Props {
  file: SplatFile;
  /** Null while the object is not on the screen. */
  viewer: Viewer | null;
}

/**
 * The button on a finished object, and what it opens: the 3D object as a file for
 * Apple devices, and a video. Both are made first and offered in a button after
 * that, because phones open their share sheet only straight from a tap. Other
 * devices only get told. For another object, give it another `key`.
 */
export function SaveAndShare({ file, viewer }: Props) {
  const sheet = useRef<HTMLDialogElement>(null);
  const leaving = useRef(new AbortController());
  const [video, setVideo] = useState<VideoState>({ name: 'none' });
  const [object, setObject] = useState<ObjectState>({ name: 'none' });
  const [format] = useState(videoFormat);
  const isFilming = video.name === 'filming';

  useEffect(() => {
    leaving.current = new AbortController();
    return () => leaving.current.abort();
  }, []);

  const film = async () => {
    if (!viewer || !format || isFilming) return;
    const { signal } = leaving.current;
    setVideo({ name: 'filming' });
    const release = keepAwake();
    try {
      const made = await makeVideo(viewer, format, signal);
      if (!signal.aborted) setVideo({ name: 'ready', file: new File([made], `${nameOf(file)}.${format.ending}`, { type: made.type }) });
    } catch (error) {
      phoneLog('no video:', String(error));
      if (!signal.aborted) setVideo({ name: 'problem' });
    } finally {
      release();
    }
  };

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
      <dialog ref={sheet} className={isFilming ? 'sheet see-through' : 'sheet'} aria-label="Save or share">
        {isFilming && <p role="status">Filming one turn of it. Keep this page open…</p>}
        <section hidden={isFilming}>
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
          {!format && <p>This browser cannot make videos.</p>}
          {format && video.name !== 'ready' && (
            <button className="button" disabled={!viewer || isFilming} onClick={() => void film()}>
              {video.name === 'problem' ? 'Try the video again' : 'Make a short video'}
            </button>
          )}
          {video.name === 'problem' && <p role="alert">The video did not work. Keep this page open while it is filmed.</p>}
          {video.name === 'ready' && (
            <>
              <button className="button" onClick={() => void giveFile(video.file)}>
                {hasShareSheet() ? 'Send or save the video' : 'Save the video'}
              </button>
              {format?.ending === 'webm' && <p>This browser makes videos that do not play on every phone. Safari and Chrome on a phone make ones that do.</p>}
            </>
          )}
        </section>
        <button className="button quiet" hidden={isFilming} onClick={() => sheet.current?.close()}>
          Close
        </button>
      </dialog>
    </>
  );
}

const nameOf = ({ name }: SplatFile) => name.replace(/\.[^.]*$/, '') || 'object';
