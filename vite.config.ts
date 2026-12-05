import { defineConfig } from 'vite';

export default defineConfig({
  // Relative base keeps the build portable: GitHub Pages project sites, a custom
  // domain, or a local `vite preview` all resolve the same emitted asset URLs.
  base: './',
  build: {
    target: 'es2022',
    assetsInlineLimit: 2048,
  },
});
