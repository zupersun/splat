import { turnSize } from '../device/quarters';
import type { CameraInfo } from '../store/scanStore';
import { isOf, pageAngle } from './videoTurn';

/** All pictures of one scan must have the same size, or the build cannot work out where they were taken. Turned on their side they are fine: see videoTurn.ts. */
export class OtherShape extends Error {}

/** The size may follow a moment after the first picture. */
const SHAPE_WAIT_MS = 1000;
const LOOK_EVERY_MS = 50;

/** Call from a tap. `expected` is what the scan was filmed with so far. The camera's size is that of a phone held upright, even when this one is not. */
export async function openCamera(video: HTMLVideoElement, expected?: CameraInfo): Promise<{ stream: MediaStream; camera: CameraInfo }> {
  if (!navigator.mediaDevices?.getUserMedia) throw new DOMException('No camera API', 'NotSupportedError');
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } },
  });
  try {
    video.srcObject = stream;
    // Refused in Low Power Mode, for one, which says nothing about the camera.
    await video.play().catch(() => { throw new Error('The video did not play'); });
    for (let waited = 0; expected && !isOf(video, expected); waited += LOOK_EVERY_MS) {
      if (waited >= SHAPE_WAIT_MS) throw new OtherShape();
      await new Promise((resolve) => setTimeout(resolve, LOOK_EVERY_MS));
    }
    const size = { width: video.videoWidth, height: video.videoHeight };
    // The page lies on its side, and the picture may have turned with it.
    const isTurned = pageAngle() % 180 !== 0 && size.width > size.height === innerWidth > innerHeight;
    return { stream, camera: expected ?? { ...turnSize(size, isTurned ? 90 : 0), label: stream.getVideoTracks()[0].label } };
  } catch (error) {
    closeCamera(video, stream);
    throw error;
  }
}

export function closeCamera(video: HTMLVideoElement, stream: MediaStream): void {
  for (const track of stream.getTracks()) track.stop();
  video.srcObject = null;
}
