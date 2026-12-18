import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig({
  esbuild: { jsx: 'automatic' },
  build: {
    outDir: 'dist-lib',
    lib: {
      entry: fileURLToPath(new URL('./src/index.ts', import.meta.url)),
      formats: ['es'],
      fileName: 'index',
      cssFileName: 'layout',
    },
    rollupOptions: {
      // Keep one React/context instance in the host and let its lockfile
      // resolve the UI runtime dependencies.
      external: /^(?:react|react-dom|lucide-react|motion|@headlessui\/react)(?:\/|$)/,
    },
  },
});
