import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { fixSolver } from './src/shape/cameras/solverFixes.ts';

const solverFixes = (): Plugin => ({
  name: 'solver-fixes',
  transform: { filter: { id: /splat\.js\/src\/sfm\/sfm\.js(\?v=|$)/ }, handler: (code) => ({ code: fixSolver(code), map: null }) },
});

/** Vite's own list leaves out what only workers use. */
const IN_WORKERS = ['fflate/LICENSE', 'splat.js/LICENSE', '@mediapipe/tasks-vision/LICENSE', '@mediapipe/tasks-vision/NOTICE'];
/** What comes without a licence text of its own. */
const BESIDES = `
## The outline models

EdgeTAM (https://huggingface.co/litert-community/MediaPipe-MaskTracker-EdgeTAM) and MagicTouch
(https://huggingface.co/litert-community/MediaPipe-InteractiveSegmenter-MagicTouch), both under the Apache License 2.0.
Its text is the first one under @mediapipe/tasks-vision/LICENSE. The site sends them packed, and otherwise unchanged.

## Eigen

The programs of MediaPipe contain Eigen, under the Mozilla Public License 2.0 (https://www.mozilla.org/MPL/2.0/).
Its source code is at https://gitlab.com/libeigen/eigen.
`;
const workerLicences = (): Plugin => ({
  name: 'worker-licences',
  apply: 'build',
  enforce: 'post',
  generateBundle: {
    order: 'post',
    async handler(_, bundle) {
      const list = bundle['licenses.md'];
      if (list?.type !== 'asset') return this.error('The list of licences is missing');
      for (const file of IN_WORKERS) list.source += `\n## ${file}\n\n${await this.fs.readFile(`node_modules/${file}`, { encoding: 'utf8' })}\n`;
      list.source += BESIDES;
    },
  },
});

/** Writes the addresses of all parts into the page, so that it can fetch them before it needs them. See src/tools.ts. */
const listParts = (): Plugin => {
  let base = '/';
  return {
    name: 'list-parts',
    apply: 'build',
    configResolved: (config) => void (base = config.base),
    transformIndexHtml: {
      order: 'post',
      handler(_, { bundle }) {
        const content = Object.keys(bundle ?? {}).filter((name) => name.endsWith('.js')).map((name) => base + name).join(' ');
        return [{ tag: 'meta', attrs: { name: 'parts', content }, injectTo: 'head' }];
      },
    },
  };
};

export default defineConfig({
  plugins: [react(), tailwindcss(), solverFixes(), workerLicences(), listParts()],
  // Splat.js has these files but does not list them as its entrances.
  resolve: {
    // The same as in tsconfig.json. The parts from shadcn/ui use it.
    tsconfigPaths: true,
    alias: Object.fromEntries(['sift', 'geometry'].map((name) => [`splat.js/${name}`, `/node_modules/splat.js/src/sfm/${name}.js`])),
  },
  // Splat.js starts its workers by relative path, which Vite's dev bundling breaks.
  optimizeDeps: { exclude: ['splat.js'] },
  // test-scans keeps an old copy of the project, with its tests.
  // Some tests do real geometry, which takes seconds when the computer is busy.
  test: { include: ['src/**/*.test.{ts,tsx}', 'bench/*.test.mjs'], testTimeout: 30_000 },
  // The objects of the loading page.
  assetsInclude: ['**/*.splats'],
  worker: { format: 'es', plugins: () => [solverFixes()] },
  // The licences of what ships ask for their text to come along.
  build: { license: { fileName: 'licenses.md' } },
});
