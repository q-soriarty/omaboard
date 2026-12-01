import { defineConfig } from 'vite';

// The package as a library, which checks that it builds on its own; the extension bundles it from source.
export default defineConfig({
  build: {
    lib: { entry: 'src/index.ts', formats: ['es'], fileName: 'index' },
    rollupOptions: { external: [/^@omaboard\//] },
  },
});
