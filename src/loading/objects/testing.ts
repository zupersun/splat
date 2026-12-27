// Only for tests.
import { gunzipSync } from 'fflate';
import type { Splat } from '../splats';
import { unpack } from './file';
import puzzleCube from './puzzleCube.splats?inline';

const file = Uint8Array.from(atob(puzzleCube.split(',')[1]!), (letter) => letter.charCodeAt(0));

export const cube: Splat[] = unpack(gunzipSync(file));
