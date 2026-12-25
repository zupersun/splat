import react from '@vitejs/plugin-react';
import { loadEnv, type Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { headersFor } from './scripts/headers.ts';
import { fixSolver } from './src/shape/solverFixes.ts';

const solverFixes = (): Plugin => ({
  name: 'solver-fixes',
  transform: { filter: { id: /splat\.js\/src\/sfm\/sfm\.js(\?v=|$)/ }, handler: (code) => ({ code: fixSolver(code), map: null }) },
});

/** Vite's own list leaves out what only workers use. */
const IN_WORKERS = ['splat.js/LICENSE', '@mediapipe/tasks-vision/LICENSE', '@mediapipe/tasks-vision/NOTICE'];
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
    },
  },
});

const shareHeaders = (): Plugin => {
  let env: Record<string, string>;
  return {
    name: 'share-headers',
    apply: 'build',
    configResolved: (config) => void (env = loadEnv(config.mode, config.root)),
    generateBundle: {
      order: 'post',
      async handler() {
        const headers = await this.fs.readFile('public/_headers', { encoding: 'utf8' });
        this.emitFile({ type: 'asset', fileName: '_headers', source: headersFor(headers, env.VITE_SHARE_URL, env.VITE_TURNSTILE_KEY) });
      },
    },
  };
};

export default defineConfig({
  plugins: [react(), solverFixes(), workerLicences(), shareHeaders()],
  // Splat.js has these files but does not list them as its entrances.
  resolve: { alias: Object.fromEntries(['sift', 'geometry'].map((name) => [`splat.js/${name}`, `/node_modules/splat.js/src/sfm/${name}.js`])) },
  // Splat.js starts its workers by relative path, which Vite's dev bundling breaks.
  optimizeDeps: { exclude: ['splat.js'] },
  // test-scans keeps an old copy of the project, with its tests.
  // Some tests do real geometry, which takes seconds when the computer is busy.
  test: { include: ['src/**/*.test.{ts,tsx}', 'share/**/*.test.ts', 'scripts/*.test.ts', 'bench/*.test.mjs'], testTimeout: 30_000, css: { include: [/shared\.css/] } },
  worker: { format: 'es', plugins: () => [solverFixes()] },
  // The licences of what ships ask for their text to come along.
  build: { license: { fileName: 'licenses.md' } },
});
