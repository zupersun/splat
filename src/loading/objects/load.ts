import { construction } from '../splats';
import { unpack } from './file';
import glassesCaseOpen from './glassesCaseOpen.splats?url';
import puzzleCube from './puzzleCube.splats?url';
import sheepMatchaGlass from './sheepMatchaGlass.splats?url';

/** The one at the top of the home page, and the one that scrolling builds. */
export const ON_HOME_PAGE = [sheepMatchaGlass, puzzleCube];
/** What takes turns with the one at the top, once all that a scan needs is here. */
export const LATER_ON_HOME_PAGE = [glassesCaseOpen];

/** Fetches an object and gets it ready to be shown. */
export async function loadObject(address: string, stop: AbortSignal): Promise<Float32Array> {
  const answer = await fetch(address, { signal: stop });
  if (!answer.ok || !answer.body) throw new Error(`An object of the loading page did not arrive: ${answer.status}`);
  const file = await new Response(answer.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return construction(unpack(new Uint8Array(file)));
}
