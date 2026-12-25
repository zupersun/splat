import type { CameraInfo } from '../store/scanStore';

/** All pictures of one scan must have the same size, or the build cannot work out where they were taken. */
export class OtherShape extends Error {}

/** The size may follow a moment after the first picture. */
const SHAPE_WAIT_MS = 1000;
const LOOK_EVERY_MS = 50;

/** Call from a tap. `expected` is what the scan was filmed with so far. */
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
    for (let waited = 0; expected && !hasShape(video, expected); waited += LOOK_EVERY_MS) {
      if (waited >= SHAPE_WAIT_MS) throw new OtherShape();
      await new Promise((resolve) => setTimeout(resolve, LOOK_EVERY_MS));
    }
    return { stream, camera: { width: video.videoWidth, height: video.videoHeight, label: stream.getVideoTracks()[0].label } };
  } catch (error) {
    closeCamera(video, stream);
    throw error;
  }
}

export const hasShape = ({ videoWidth, videoHeight }: HTMLVideoElement, { width, height }: CameraInfo) => videoWidth === width && videoHeight === height;

export function closeCamera(video: HTMLVideoElement, stream: MediaStream): void {
  for (const track of stream.getTracks()) track.stop();
  video.srcObject = null;
}
