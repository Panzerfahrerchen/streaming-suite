import { cpSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { configDefaults, defineConfig } from 'vitest/config';
import { apiPlugin } from './server/vitePlugin.ts';

// public/brand/ holds the user's own files (logo, background, sounds): the dev server serves it live, the build never
// copies it. Only the folders listed here go into dist/client/ (and from there into a release).
function copyShippedPublic(folders: string[]): Plugin {
  return {
    name: 'copy-shipped-public',
    apply: 'build',
    closeBundle() {
      for (const f of folders) {
        const from = fileURLToPath(new URL('./public/' + f, import.meta.url));
        if (existsSync(from)) cpSync(from, fileURLToPath(new URL('./dist/client/' + f, import.meta.url)), { recursive: true });
      }
    }
  };
}

export default defineConfig({
  root: 'src',
  base: '/',
  publicDir: '../public',
  plugins: [react(), apiPlugin(), copyShippedPublic(['fonts', 'stinger'])],
  build: {
    outDir: '../dist/client',
    emptyOutDir: true,
    copyPublicDir: false,
    rollupOptions: {
      input: {
        index: fileURLToPath(new URL('./src/index.html', import.meta.url))
           },
      output: {
        entryFileNames: 'assets/[name]-[hash].js',
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash].[ext]'
          }
       }
     },
  // STREAM_TOOL_SECRETS_BACKEND=fake: server/api.ts uses an in-memory secrets backend, never the real OS keystore
  test: { root: fileURLToPath(new URL('.', import.meta.url)), environment: 'node', include: ['**/*.test.{js,jsx,ts,tsx}'], exclude: [...configDefaults.exclude, 'dist/**', 'release-out/**', 'exports/**'], env: { STREAM_TOOL_SECRETS_BACKEND: 'fake' } }
});
