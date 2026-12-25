import { findFeatures, findSightings, type PictureFeatures, type Sightings } from './features';
import { SideFinder, type Aim, type Look } from '../capture/sides';
import type { Quaternion } from '../capture/motion';
import type { Outline } from './shot';

/** `ahead` is what was found in the picture before. */
export type FeatureJob = { picture: Blob; solvePixels: number; ahead?: Sightings } & ({ kind: 'sightings'; held?: Quaternion; aim: Aim } | { kind: 'features'; outline: Outline | null });
/** `took` says how long each part of the work took. */
export type FeatureAnswer = ({ features: PictureFeatures; /** What stands out in the whole picture, when that was not known yet. */ whole?: Sightings } | { sightings: Sightings; look: Look } | { problem: string }) & { took: string };

/** Of the scan that is being filmed. A new scan starts a new worker. */
const sides = new SideFinder();
const SMALL = 135;

self.onmessage = async ({ data: job }: MessageEvent<FeatureJob>) => {
  let answer: FeatureAnswer;
  let before = performance.now();
  const parts: string[] = [];
  const onPart = (part: string) => {
    const now = performance.now();
    parts.push(`${part} ${((now - before) / 1000).toFixed(2)}`);
    before = now;
  };
  const took = () => parts.join(', ');
  try {
    const image = await createImageBitmap(job.picture);
    onPart('open');
    try {
      if (job.kind === 'sightings') {
        const sightings = findSightings(image, job.solvePixels, job.ahead);
        onPart('landmarks');
        const look = sides.add(sightings, smallCopy(image), job.held, job.aim);
        onPart('side');
        answer = { sightings, look, took: took() };
      } else {
        const { whole, ...features } = findFeatures(image, job.outline, job.solvePixels, job.ahead, onPart);
        answer = { features, ...(whole !== job.ahead && { whole }), took: took() };
      }
    } finally {
      image.close();
    }
  } catch (error) {
    answer = { problem: String(error), took: took() };
  }
  self.postMessage(answer, { transfer: 'features' in answer ? [answer.features.gray.buffer, answer.features.colours.buffer] : [] });
};

function smallCopy(image: ImageBitmap) {
  const [width, height] = [SMALL, Math.round((SMALL * image.height) / image.width)];
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, width, height);
  const { data } = context.getImageData(0, 0, width, height);
  canvas.width = canvas.height = 0;
  const rgb = new Uint8Array(width * height * 3);
  for (let i = 0; i < width * height; i++) for (let k = 0; k < 3; k++) rgb[i * 3 + k] = data[i * 4 + k];
  return { width, height, rgb };
}
