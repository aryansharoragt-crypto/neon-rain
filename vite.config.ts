import { defineConfig } from 'vite';

export default defineConfig({
  // GitHub Pages project site: https://<user>.github.io/neon-rain/
  base: '/neon-rain/',
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1800,
  },
});
