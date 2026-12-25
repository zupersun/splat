import { useEffect, useRef, useState } from 'react';
import { keepAwake } from '../keepAwake';
import { phoneLog } from '../phoneLog';
import type { SplatFile, Viewer } from '../viewer/createViewer';
import { giveFile, hasShareSheet } from './giveFile';
import { makeVideo, videoFormat } from './pictures';

type VideoState = { name: 'none' } | { name: 'filming' } | { name: 'ready'; file: File } | { name: 'problem' };

interface Props {
  file: SplatFile;
  /** Null while the object is not on the screen. */
  viewer: Viewer | null;
}

/**
 * The button on a finished object, and what it opens: a video and the 3D file.
 * The video is made first and offered in a second button, because phones open their
 * share sheet only straight from a tap. For another object, give it another `key`.
 */
export function SaveAndShare({ file, viewer }: Props) {
  const sheet = useRef<HTMLDialogElement>(null);
  const leaving = useRef(new AbortController());
  const [video, setVideo] = useState<VideoState>({ name: 'none' });
  const [fileSaid, setFileSaid] = useState('');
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

  const saveFile = async () => {
    const given = await giveFile(new File([file.bytes], file.name, { type: 'application/octet-stream' }));
    setFileSaid(given === 'cancelled' ? '' : 'To look at it later, open this site and choose “Open a 3D file”.');
  };

  return (
    <>
      <button onClick={() => sheet.current?.showModal()}>Save or share</button>
      <dialog ref={sheet} className={isFilming ? 'sheet see-through' : 'sheet'} aria-label="Save or share">
        {isFilming && <p role="status">Filming one turn of it. Keep this page open…</p>}
        <section hidden={isFilming}>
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
          <button className="button" onClick={() => void saveFile()}>
            Save the 3D file
          </button>
          {fileSaid && <p role="status">{fileSaid}</p>}
        </section>
        <button className="button quiet" hidden={isFilming} onClick={() => sheet.current?.close()}>
          Close
        </button>
      </dialog>
    </>
  );
}

const nameOf = ({ name }: SplatFile) => name.replace(/\.[^.]*$/, '') || 'object';
