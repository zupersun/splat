import { useEffect, useRef, useState } from 'react';
import { keepAwake } from '../keepAwake';
import { phoneLog } from '../phoneLog';
import type { SplatFile, Viewer } from '../viewer/createViewer';
import { giveFile, hasShareSheet, share } from './giveFile';
import { linkOf, SHARE_ADDRESS, ShareProblem, TROUBLE_TEXT, unshare, upload, type Link, type Trouble } from './links';
import { makeVideo, takePoster, videoFormat } from './pictures';
import { personToken } from './turnstile';

type LinkState =
  | { name: 'none' }
  | { name: 'looking' }
  | { name: 'uploading'; fraction: number }
  | { name: 'ready'; link: Link; said?: string; deleting?: 'asked' | 'going' }
  | { name: 'problem'; trouble: Trouble };

type VideoState = { name: 'none' } | { name: 'filming' } | { name: 'ready'; file: File } | { name: 'problem' };

interface Props {
  file: SplatFile;
  /** Null while the object is not on the screen. */
  viewer: Viewer | null;
}

/**
 * The button on a finished object, and what it opens: a link, a video and the 3D file.
 * What takes time is made first and offered in a second button, because phones open their
 * share sheet only straight from a tap. For another object, give it another `key`.
 */
export function SaveAndShare({ file, viewer }: Props) {
  const sheet = useRef<HTMLDialogElement>(null);
  const check = useRef<HTMLDivElement>(null);
  const leaving = useRef(new AbortController());
  const uploading = useRef<AbortController | null>(null);
  const [link, setLink] = useState<LinkState>({ name: 'none' });
  const [video, setVideo] = useState<VideoState>({ name: 'none' });
  const [fileSaid, setFileSaid] = useState('');
  const [format] = useState(videoFormat);
  const canLink = SHARE_ADDRESS !== '' && /\.spz$/i.test(file.name);
  const isFilming = video.name === 'filming';
  const isBusy = isFilming || link.name === 'uploading';

  useEffect(() => {
    leaving.current = new AbortController();
    return () => {
      leaving.current.abort();
      uploading.current?.abort();
    };
  }, []);

  const open = async () => {
    sheet.current?.showModal();
    if (!canLink || link.name === 'uploading') return;
    const { signal } = leaving.current;
    if (link.name !== 'ready') setLink({ name: 'looking' });
    const found = await linkOf(file.bytes).catch(() => null);
    if (signal.aborted) return;
    setLink((now) => {
      if (now.name !== 'looking' && now.name !== 'ready') return now; // The person was faster.
      return found ? { name: 'ready', link: found } : { name: 'none' };
    });
  };

  const makeLink = async () => {
    if (!viewer || isBusy) return;
    uploading.current = new AbortController();
    const { signal } = uploading.current;
    setLink({ name: 'uploading', fraction: 0 });
    const release = keepAwake();
    try {
      const { poster, fit } = await takePoster(viewer);
      signal.throwIfAborted();
      const token = await personToken(check.current!, signal).catch(() => {
        throw signal.aborted ? signal.reason : new ShareProblem('notAPerson');
      });
      const made = await upload({ object: file.bytes, poster, fit, start: file.view?.start, token, signal, onProgress: (fraction) => !signal.aborted && setLink({ name: 'uploading', fraction }) });
      if (!signal.aborted) setLink({ name: 'ready', link: made });
    } catch (error) {
      if (leaving.current.signal.aborted) return;
      if (signal.aborted) return setLink({ name: 'none' });
      phoneLog('no link:', String(error));
      setLink({ name: 'problem', trouble: error instanceof ShareProblem ? error.trouble : 'failed' });
    } finally {
      release();
    }
  };

  const sendLink = async (link: Link) => {
    if (!(await share({ url: link.url }))) await copyLink(link);
  };
  const copyLink = async (link: Link) => {
    const copied = await navigator.clipboard.writeText(link.url).then(() => true, () => false);
    setLink({ name: 'ready', link, said: copied ? 'Copied' : 'Hold the link above to copy it.' });
  };
  const deleteLink = async (link: Link) => {
    setLink({ name: 'ready', link, deleting: 'going' });
    try {
      await unshare(file.bytes, link);
      if (!leaving.current.signal.aborted) setLink({ name: 'none' });
    } catch (error) {
      const trouble = error instanceof ShareProblem ? error.trouble : 'failed';
      setLink({ name: 'ready', link, said: trouble === 'offline' ? 'It is not deleted. Check your connection, then try again.' : 'It is not deleted. Try again in a few minutes.' });
    }
  };

  const film = async () => {
    if (!viewer || !format || isBusy) return;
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
      <button onClick={() => void open()}>Save or share</button>
      <dialog ref={sheet} className={isFilming ? 'sheet see-through' : 'sheet'} aria-label="Save or share">
        {isFilming && <p role="status">Filming one turn of it. Keep this page open…</p>}
        {canLink && (
          <section hidden={isFilming}>
            {link.name === 'looking' && <p role="status">One moment…</p>}
            {(link.name === 'none' || link.name === 'problem') && (
              <>
                {link.name === 'problem' && <p role="alert">{TROUBLE_TEXT[link.trouble]}</p>}
                <button className="button primary" disabled={!viewer || isBusy} onClick={() => void makeLink()}>
                  {link.name === 'problem' ? 'Try again' : 'Make a link'}
                </button>
                <p>This uploads the finished object and a picture of it. Anyone with the link can see it, for a week. What you filmed stays on this device.</p>
              </>
            )}
            {link.name === 'uploading' && (
              <>
                <p role="status">{link.fraction < 1 ? 'Uploading…' : 'Almost there…'}</p>
                <progress max={1} value={link.fraction} aria-label="Upload" />
                <button className="button" onClick={() => uploading.current?.abort()}>
                  Cancel
                </button>
              </>
            )}
            {link.name === 'ready' && (
              <>
                <a className="link" href={link.link.url} target="_blank" rel="noreferrer">
                  {link.link.url}
                </a>
                <div className="buttons">
                  {hasShareSheet() && (
                    <button className="button primary" onClick={() => void sendLink(link.link)}>
                      Send link
                    </button>
                  )}
                  <button className="button" onClick={() => void copyLink(link.link)}>
                    Copy link
                  </button>
                </div>
                <p role="status">{link.said ?? `It works until ${new Date(link.link.until).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}.`}</p>
                {link.deleting === 'asked' ? (
                  <button className="button quiet" onClick={() => void deleteLink(link.link)}>
                    Tap again to delete it for everyone
                  </button>
                ) : (
                  <button className="button quiet" disabled={link.deleting === 'going'} onClick={() => setLink({ ...link, deleting: 'asked' })}>
                    {link.deleting === 'going' ? 'Deleting…' : 'Delete link'}
                  </button>
                )}
              </>
            )}
            <div ref={check} />
          </section>
        )}
        <section hidden={isFilming}>
          {!format && <p>This browser cannot make videos.</p>}
          {format && video.name !== 'ready' && (
            <button className="button" disabled={!viewer || isBusy} onClick={() => void film()}>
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
