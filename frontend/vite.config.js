import {defineConfig} from 'vite';
import {fileURLToPath} from 'node:url';
import tailwind from '@tailwindcss/postcss';

export default defineConfig({
  base: './',
  esbuild: {jsx: 'automatic'},
  resolve: {alias: {'@': fileURLToPath(new URL('.', import.meta.url))}},
  css: {postcss: {plugins: [tailwind()]}},
  build: {outDir: '../dashboard', emptyOutDir: true}
});
