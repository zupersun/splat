import { construction } from '../splats';
import duck from './duck.splats?url';
import { unpack } from './file';
import glassesCase from './glassesCase.splats?url';
import mug from './mug.splats?url';
import puzzleCube from './puzzleCube.splats?url';

/** In the order in which they are shown. */
export const OBJECTS = [puzzleCube, glassesCase, mug, duck];
/** The one at the top of the home page, and the one that scrolling builds. */
export const ON_HOME_PAGE = [glassesCase, puzzleCube];

/** Fetches an object and gets it ready to be shown. */
export async function loadObject(address: string, stop: AbortSignal): Promise<Float32Array> {
  const answer = await fetch(address, { signal: stop });
  if (!answer.ok || !answer.body) throw new Error(`An object of the loading page did not arrive: ${answer.status}`);
  const file = await new Response(answer.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return construction(unpack(new Uint8Array(file)));
}
