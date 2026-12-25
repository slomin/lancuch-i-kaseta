import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig({
  base: './',
  assetsInclude: ['**/*.bin'],
  plugins: [viteSingleFile()],
  server: { allowedHosts: true },
  preview: { allowedHosts: true },
  build: { target: 'es2022', assetsInlineLimit: 1e8, chunkSizeWarningLimit: 6000 },
});
