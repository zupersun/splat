// People turn the phone sideways or upside down while they film. The page and
// the camera's picture may then turn with it, together, one after the other, or
// not at all. All pictures of a scan are kept as the phone sees them when it is
// held upright. So they have one shape, and go with its motion sensor.

import type { Turned } from '../device/quarters';
import type { CameraInfo } from '../store/scanStore';
import type { Axes } from './motion';

type Size = Pick<CameraInfo, 'width' | 'height'>;
type Video = Pick<HTMLVideoElement, 'videoWidth' | 'videoHeight'>;

/** Safari has changed the size of the picture a moment after the page (WebKit bug 220326). Until both have been the same for so long, nobody knows which way up a picture is. How long it really takes was not measured. */
const SETTLE_MS = 400;
/** With less than this share of gravity along the screen, the phone lies too flat to say which way it was turned. */
const LEANS = 0.5;

/**
 * How far anticlockwise the phone was turned when the page turned with it. The
 * older of the two ways to ask comes first: for the same way of holding the
 * phone, `screen.orientation.angle` is 90 on an iPhone where Android says 270
 * (WebKit bug 254863).
 */
export function pageAngle(): Turned {
  const angle = (globalThis as { orientation?: unknown }).orientation;
  return (((typeof angle === 'number' ? angle : (globalThis.screen?.orientation?.angle ?? 0)) + 360) % 360) as Turned;
}

/** Whether a video shows pictures of this camera, upright or on their side. */
export function isOf(video: Video, camera: Size): boolean {
  return hasShape(video, camera) || isOnItsSide(video, camera);
}
const hasShape = ({ videoWidth, videoHeight }: Video, { width, height }: Size) => videoWidth === width && videoHeight === height;
const isOnItsSide = ({ videoWidth, videoHeight }: Video, { width, height }: Size) => videoWidth === height && videoHeight === width;

export class VideoTurn {
  /** How far the video has to be turned to show what the upright phone sees. */
  turned: Turned = 0;
  private seen: string | undefined;
  private since = 0;
  private settled = true;

  constructor(private readonly camera: Size) {}

  /** `up` is as in `upFrom`. While it is 'turning', nobody can tell what a picture shows. 'other' is another kind of picture. The first time it answers at once. */
  read(video: Video, page: Turned, now: number, up?: Axes): 'steady' | 'turning' | 'other' {
    const seen = `${video.videoWidth} ${video.videoHeight} ${page}`;
    if (this.seen !== seen) {
      this.settled = false;
      this.since = this.seen === undefined ? -Infinity : now;
      this.seen = seen;
    }
    if (this.settled) return 'steady';
    if (now - this.since < SETTLE_MS) return 'turning';
    if (!isOf(video, this.camera)) return 'other';
    this.settled = true;
    this.turned = this.find(video, page, up);
    return 'steady';
  }

  /** The next answer comes at once, because nobody asked for a while. */
  forget(): void {
    this.seen = undefined;
  }

  private find(video: Video, page: Turned, up: Axes | undefined): Turned {
    // With the page on its side and this shape, the picture did not turn with it.
    if (hasShape(video, this.camera)) return page === 180 ? 180 : 0;
    if (up && Math.abs(up[0]) > LEANS && Math.abs(up[0]) > Math.abs(up[1])) return up[0] > 0 ? 90 : 270;
    return page === 270 ? 270 : 90;
  }
}
