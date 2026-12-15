import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, loadEnv } from 'vite';
import { configDefaults } from 'vitest/config';

const webRoot = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig(({ command, mode }) => {
  const env = command === 'serve'
    ? loadEnv(mode, webRoot, ['VITE_API_PROXY_TARGET', 'VITE_DEV_POLLING'])
    : {};

  return {
    plugins: [react(), tailwindcss()],
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    test: {
      include: ['tests/**/*.{test,spec}.{ts,tsx}'],
      exclude: [...configDefaults.exclude, 'tests/e2e/**', 'tests/contract/**'],
    },
    // The proxy and watcher are server-side; no environment values enter the browser.
    envPrefix: [],
    base: command === 'build' ? '/portal-assets/' : '/',
    build: { manifest: 'manifest.json' },
    server: {
      host: '127.0.0.1',
      watch: env.VITE_DEV_POLLING === 'true' ? { usePolling: true, interval: 300 } : undefined,
      // Keep the browser's Host so Laravel can verify the same-origin dev request.
      proxy: {
        '/api': {
          target: env.VITE_API_PROXY_TARGET || 'http://127.0.0.1:19014',
          changeOrigin: false,
        },
      },
    },
  };
});
