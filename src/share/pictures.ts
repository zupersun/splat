// The picture and the video of a finished object, both taken from the viewer on the screen.

import type { Posed, Viewer } from '../viewer/createViewer';

/** Chat apps want at least 900 pixels across for a large preview. */
const POSTER_SIDE = 1200;
const POSTER_QUALITY = 0.85;

const VIDEO_SIDE = 720;
const VIDEO_FRAMES = 30;
const VIDEO_BITS = 5_000_000;
/** One full turn, so that it starts again where it ends. */
const VIDEO_MS = 6000;

/** Sorting the splats takes a few frames. A phone that is slower than this gets the picture as it is. */
const LONGEST_WAIT = 3000;

export interface VideoFormat {
  type: string;
  ending: 'mp4' | 'webm';
}

/** The best kind of video this browser makes, or null. Only H.264 in an mp4 plays on every phone. */
export function videoFormat(): VideoFormat | null {
  if (typeof MediaRecorder === 'undefined' || !HTMLCanvasElement.prototype.captureStream) return null;
  const type = ['video/mp4;codecs=avc1.42E01F', 'video/mp4;codecs=avc1', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8'].find((one) => MediaRecorder.isTypeSupported(one));
  return type ? { type, ending: type.startsWith('video/mp4') ? 'mp4' : 'webm' } : null;
}

/** The object as the link shows it first. `fit` is how much smaller than there, see framing.ts. */
export async function takePoster(viewer: Viewer): Promise<{ poster: Blob; fit: number }> {
  const posed = viewer.pose(POSTER_SIDE, POSTER_SIDE);
  try {
    await settle(posed);
    posed.draw(0);
    // Asked for right after drawing, because the browser may empty the canvas later.
    const poster = await new Promise<Blob | null>((resolve) => posed.canvas.toBlob(resolve, 'image/jpeg', POSTER_QUALITY));
    if (!poster) throw new Error('No picture came out');
    return { poster, fit: posed.fit };
  } finally {
    posed.end();
  }
}

/** Films one turn of the object, which takes as long as the video lasts. */
export async function makeVideo(viewer: Viewer, { type }: VideoFormat, signal: AbortSignal): Promise<Blob> {
  const posed = viewer.pose(VIDEO_SIDE, VIDEO_SIDE);
  const stream = posed.canvas.captureStream(VIDEO_FRAMES);
  try {
    await settle(posed);
    posed.draw(0);
    const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: VIDEO_BITS });
    const parts: Blob[] = [];
    recorder.ondataavailable = ({ data }) => parts.push(data);
    const finished = new Promise<void>((resolve, reject) => {
      recorder.onstop = () => resolve();
      recorder.onerror = () => reject(new Error('Recording stopped'));
    });
    recorder.start();
    const started = performance.now();
    for (let time = 0; time < VIDEO_MS; time = performance.now() - started) {
      posed.draw((time / VIDEO_MS) * 2 * Math.PI);
      await nextFrame();
      signal.throwIfAborted();
      // A hidden page is not drawn, so the video would stand still.
      if (document.hidden) throw new Error('The page was hidden');
    }
    recorder.stop();
    await finished;
    const video = new Blob(parts, { type: type.split(';')[0] });
    if (video.size === 0) throw new Error('The video is empty');
    return video;
  } finally {
    for (const track of stream.getTracks()) track.stop();
    posed.end();
  }
}

async function settle(posed: Posed): Promise<void> {
  const started = performance.now();
  let calm = 0;
  while (calm < 3 && performance.now() - started < LONGEST_WAIT) {
    posed.draw(0);
    await nextFrame();
    calm = posed.settled() ? calm + 1 : 0;
  }
}

/** Also goes on when the page is hidden, where browsers stop asking for frames. */
const nextFrame = () =>
  new Promise<void>((resolve) => {
    const late = setTimeout(resolve, 500);
    requestAnimationFrame(() => {
      clearTimeout(late);
      resolve();
    });
  });
