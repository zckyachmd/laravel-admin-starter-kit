import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { configDefaults } from 'vitest/config';

const webRoot = fileURLToPath(new URL('.', import.meta.url));

// The same static manifest is mounted at the Portal root by NGINX and the local gateway.
function portalInstallAssets() {
  return {
    name: 'portal-install-assets',
    configureServer(server: import('vite').ViteDevServer) {
      server.middlewares.use((request, response, next) => {
        const path = request.url?.split('?', 1)[0] ?? '';
        if (/^\/(?:[a-z][a-z0-9-]*\/)?manifest\.webmanifest$/.test(path)) {
          request.url = '/manifest.webmanifest';
          response.setHeader('Content-Type', 'application/manifest+json');
          response.setHeader('Cache-Control', 'no-cache');
        } else if (/^\/(?:[a-z][a-z0-9-]*\/)?sw\.js$/.test(path)) {
          request.url = '/sw.js';
          response.setHeader('Content-Type', 'application/javascript');
          response.setHeader('Cache-Control', 'no-cache');
        } else if (/^\/portal-assets\/icons\/icon-(?:192|512)\.png$/.test(path)) {
          request.url = path.slice('/portal-assets'.length);
        }
        next();
      });
    },
  };
}


// Keep Fast Refresh for presentation. These state owners can change hook order
// across module boundaries; reload the dev document rather than reusing that state.
function portalStateReload(): Plugin {
  return {
    name: 'portal-state-reload',
    apply: 'serve',
    hotUpdate({ file, modules, timestamp }) {
      if (this.environment.name !== 'client' || modules.length === 0
        || !/\/src\/(?:app\/portal-workspace\.tsx|layouts\/portal-layout\.tsx|features\/notifications\/use-(?:portal-inbox|inbox-realtime)\.ts)$/.test(file.replaceAll('\\', '/'))) {
        return;
      }

      const invalidated = new Set<(typeof modules)[number]>();
      for (const module of modules) this.environment.moduleGraph.invalidateModule(module, invalidated, timestamp, true);
      this.environment.hot.send({ type: 'full-reload', path: '*' });
      return [];
    },
  };
}

// The dev reverse proxy preserves Host. Admit only the browser-facing APP_URL
// hostname; no extra allowed-host setting or subdomain wildcard is needed.
function applicationHost(origin: string | undefined): string[] {
  if (!origin) return [];
  try {
    const url = new URL(origin);
    if ((url.protocol === 'http:' || url.protocol === 'https:') && url.origin === origin
      && url.hostname.length <= 253 && url.hostname.split('.').every(
        (label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label),
      )) {
      return [url.hostname];
    }
  } catch {
    // Invalid application origins cannot grant extra hosts.
  }
  return [];
}

export default defineConfig(({ command, mode }) => {
  const env = command === 'serve'
    ? loadEnv(mode, webRoot, ['APP_URL', 'VITE_API_PROXY_TARGET', 'VITE_DEV_POLLING'])
    : {};

  const contact = loadEnv(mode, webRoot, ['VITE_SUPPORT_EMAIL']).VITE_SUPPORT_EMAIL?.trim() ?? '';
  const supportEmail = contact.length <= 254 && /^[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,63}$/.test(contact)
    ? contact : '';

  return {
    define: { 'import.meta.env.VITE_SUPPORT_EMAIL': JSON.stringify(supportEmail) },
    plugins: [portalStateReload(), react(), tailwindcss(), portalInstallAssets()],
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    test: {
      include: ['tests/**/*.{test,spec}.{ts,tsx}'],
      exclude: [...configDefaults.exclude, 'tests/e2e/**', 'tests/contract/**'],
    },
    // The proxy and watcher are server-side; only the public support contact is explicitly exposed.
    envPrefix: [],
    base: command === 'build' ? '/portal-assets/' : '/',
    build: { manifest: 'manifest.json' },
    server: {
      host: '127.0.0.1',
      allowedHosts: applicationHost(env.APP_URL),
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
