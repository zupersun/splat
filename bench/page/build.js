// Does what src/build/object.worker.ts does, with outlines that are right.
import { Matrix4, Quaternion } from 'three';
import { LEVELS } from '../../src/build/levels';
import { buildObject, solveObject } from '../../src/shape/fromScan';
import { writeSpz } from '../../src/shape/spz';

const never = new AbortController().signal;

window.build = async (folder, frames) => {
  const started = performance.now(), log = [];
  const say = (line) => log.push(`${((performance.now() - started) / 1000).toFixed(2)} ${line}`);
  const [{ solvePixels, ...settings }] = LEVELS;
  const load = async (name) => (await fetch(`${folder}/${name}`)).blob();
  const pictures = await Promise.all(frames.map(({ file }) => load(file)));
  const solved = await solveObject({
    pictures,
    outlines: await Promise.all(frames.map(async ({ mask }) => outlineIn(await load(mask)))),
    sightings: [],
    hands: frames.map(({ hand, seg }) => hand || seg < 0),
    turns: frames.map(({ turn }) => turn),
    solvePixels,
  }, never, say, () => {});
  if (!solved) throw new Error('No cameras were found');
  if (solved.flat) throw new Error('It was taken for a flat sheet, which has no shape to score');

  const adapter = await navigator.gpu.requestAdapter();
  const device = await adapter.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: Math.min(adapter.limits.maxStorageBufferBindingSize, 2 ** 28) } });
  device.addEventListener('uncapturederror', ({ error }) => say(`graphics error: ${error.message}`));

  const { splats, gloss, cameras, toFile } = await buildObject(device, pictures, solved, settings, never, (step, share) => say(`${step} ${share.toFixed(2)}`), undefined, say);
  const seconds = (performance.now() - started) / 1000;
  const [a, b, c, d, e, f, g, h, i] = toFile.turn;
  return {
    bytes: new Uint8Array(await writeSpz(splats, gloss)).toBase64(),
    cams: cameras.map(({ picture, R, t }) => ({ imgIdx: picture, R: [...R], t: [...t] })),
    transform: { scale: toFile.scale, quaternion: new Quaternion().setFromRotationMatrix(new Matrix4().set(a, b, c, 0, d, e, f, 0, g, h, i, 0, 0, 0, 0, 1)).toArray(), translate: [...toFile.slide] },
    positions: solved.positions,
    seconds,
    log,
  };
};

async function outlineIn(blob) {
  const image = await createImageBitmap(blob), { width, height } = image;
  const context = new OffscreenCanvas(width, height).getContext('2d');
  context.drawImage(image, 0, 0);
  const { data } = context.getImageData(0, 0, width, height);
  return { mask: Uint8Array.from({ length: width * height }, (_, i) => (data[i * 4] > 127 ? 255 : 0)), width, height };
}
