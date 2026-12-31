// What a scan needs, for the home page, which begins to fetch it, and the scan page, which waits for it.

import { fetchWhole } from './cutout/files';
import { fetchModel } from './cutout/outliner';
import { fetchDepthModel } from './depth/files';
import { guessesDepth } from './depth/trial';
import { phoneLog } from './phoneLog';
import { fetchParts, Tools } from './tools';

// The solver and the 3D library are large, so they load only once there is something to build.
export const loadBuildScreen = () => import('./build/BuildScreen');

export const tools = new Tools({
  parts: async (onArriving) => {
    await fetchParts(fetchWhole, onArriving);
    await loadBuildScreen();
  },
  model: async (onArriving) => {
    await fetchModel(onArriving);
    // Nobody waits for this one: a scan works without it, and it is fetched again when it is needed.
    if (guessesDepth) fetchDepthModel().catch((error) => phoneLog('the depth model did not arrive:', String(error)));
  },
});
