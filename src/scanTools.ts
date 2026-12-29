// What a scan needs, for the home page, which begins to fetch it, and the scan page, which waits for it.

import { fetchWhole } from './cutout/files';
import { fetchModel } from './cutout/outliner';
import { fetchParts, Tools } from './tools';

// The solver and the 3D library are large, so they load only once there is something to build.
export const loadBuildScreen = () => import('./build/BuildScreen');

export const tools = new Tools({
  parts: async (onArriving) => {
    await fetchParts(fetchWhole, onArriving);
    await loadBuildScreen();
  },
  model: fetchModel,
});
