import { defineConfig } from 'vite';

// Relative base: the same build works at https://<user>.github.io/<repo>/, on a custom
// domain, or from any sub-folder, and the service worker scope follows the page.
export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    outDir: 'dist',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1500,
  },
});
