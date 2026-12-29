import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import { compilerOptions } from './tsconfig.json';

export default defineConfig({
  publicDir: false,
  resolve: {
    alias: Object.fromEntries(
      Object.entries(compilerOptions.paths).map(([name, [path]]) => [
        name,
        resolve(import.meta.dirname, path),
      ]),
    ),
  },
  build: {
    target: 'es2022',
    outDir: 'dist',
    lib: {
      entry: {
        testing: 'src/game/test/testing.ts',
        index: 'src/game/production.ts',
        utils: 'src/game/utils/index.ts',
        cards: 'src/game/utils/cards.ts',
        decks: 'src/game/utils/decks.ts',
        queries: 'src/game/queries.ts',
        types: 'src/types/production.ts',
      },
      formats: ['es', 'cjs'],
    },
    rollupOptions: {
      // The combat and query modules form one initialization cycle.
      output: {
        manualChunks(id) {
          if (id.includes('/src/game/effectResolver/')) return 'resolver';
        },
      },
      external: /^(boardgame\.io|immer|nanoid|zod|@noble\/hashes)(\/|$)/,
    },
  },
});
