import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, loadEnv } from 'vite';
import { configDefaults } from 'vitest/config';

const webRoot = fileURLToPath(new URL('.', import.meta.url));

// The same static manifest is mounted at the Portal root by NGINX and the local gateway.
function portalInstallAssets() {
  return {
    name: 'portal-install-assets',
    configureServer(server: import('vite').ViteDevServer) {
      server.middlewares.use((request, response, next) => {
        const path = request.url?.split('?', 1)[0] ?? '';
        if (/^\/(?:[a-z][a-z0-9-]*\/)?portal\.webmanifest$/.test(path)) {
          request.url = '/portal.webmanifest';
          response.setHeader('Content-Type', 'application/manifest+json');
        } else if (/^\/(?:[a-z][a-z0-9-]*\/)?portal-push-sw\.js$/.test(path)) {
          request.url = '/portal-push-sw.js';
          response.setHeader('Content-Type', 'application/javascript');
          response.setHeader('Cache-Control', 'no-cache');
        } else if (/^\/portal-assets\/pwa\/portal-icon-(?:192|512)\.png$/.test(path)) {
          request.url = path.slice('/portal-assets'.length);
        }
        next();
      });
    },
  };
}


export default defineConfig(({ command, mode }) => {
  const env = command === 'serve'
    ? loadEnv(mode, webRoot, ['VITE_API_PROXY_TARGET', 'VITE_DEV_POLLING'])
    : {};

  const rawVersion = loadEnv(mode, webRoot, ['VITE_APP_VERSION']).VITE_APP_VERSION;
  const appVersion = typeof rawVersion === 'string' && /^[A-Za-z0-9][A-Za-z0-9._+-]{0,47}$/.test(rawVersion)
    ? rawVersion : '';

  return {
    define: { 'import.meta.env.VITE_APP_VERSION': JSON.stringify(appVersion) },
    plugins: [react(), tailwindcss(), portalInstallAssets()],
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
