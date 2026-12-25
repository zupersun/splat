// Builds the page behind a link into share/site, from where the Worker serves it.
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  root: new URL('page', import.meta.url).pathname,
  plugins: [react()],
  build: {
    outDir: '../site',
    emptyOutDir: true,
    license: { fileName: 'licenses.md' },
    rolldownOptions: { input: new URL('page/shell.html', import.meta.url).pathname },
  },
});
