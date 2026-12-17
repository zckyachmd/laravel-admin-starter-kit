import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { tanstackRouter } from '@tanstack/router-plugin/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, loadEnv, type Plugin, type ProxyOptions } from 'vite';
import { configDefaults } from 'vitest/config';
import { readDevTls } from './scripts/dev-tls.ts';

const webRoot = fileURLToPath(new URL('.', import.meta.url));

// Optional first-party artwork, not a URL or a runtime upload.
function publicBrandLogo(): string {
  const file = new URL('./branding/logo.png', import.meta.url);
  if (!existsSync(file)) return '';
  const stat = lstatSync(file);
  if (!stat.isFile() || stat.size < 33 || stat.size > 65_536) {
    throw new Error('branding/logo.png must be a PNG no larger than 64 KiB.');
  }
  const png = readFileSync(file);
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  if (png.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a'
    || png.readUInt32BE(8) !== 13 || png.toString('ascii', 12, 16) !== 'IHDR'
    || width < 1 || height < 1 || width > 512 || height > 512) {
    throw new Error('branding/logo.png must be a PNG up to 512 × 512 pixels.');
  }
  return 'data:image/png;base64,' + png.toString('base64');
}

// These static worker and icon paths mirror the production gateway.
function portalInstallAssets(logo: string): Plugin {
  const logoVersion = logo && createHash('sha256').update(logo).digest('hex').slice(0, 12);
  const worker = () => readFileSync(new URL('./public/sw.js', import.meta.url), 'utf8')
    .replace("const logoCacheSuffix = '';", `const logoCacheSuffix = '${logoVersion ? '-' + logoVersion : ''}';`);
  const offline = () => readFileSync(new URL('./public/offline.html', import.meta.url), 'utf8').replace(
    '<!-- Public brand logo -->', logo ? '<img class="brand-image" src="' + logo + '" alt="" width="36" height="36">' : '',
  );

  return {
    name: 'portal-install-assets',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'offline.html', source: offline() });
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: worker() });
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const path = request.url?.split('?', 1)[0] ?? '';
        if (/^\/(?:[a-z][a-z0-9-]*\/)?sw\.js$/.test(path)) {
          if (!['GET', 'HEAD'].includes(request.method ?? '')) {
            response.statusCode = 404;
            response.end();
            return;
          }
          response.setHeader('Content-Type', 'application/javascript');
          response.setHeader('Cache-Control', 'no-cache');
          response.end(request.method === 'HEAD' ? undefined : worker());
          return;
        } else if (/^\/(?:[a-z][a-z0-9-]*\/)?offline\.html$/.test(path)) {
          if (!['GET', 'HEAD'].includes(request.method ?? '')) {
            response.statusCode = 404;
            response.end();
            return;
          }
          response.setHeader('Content-Type', 'text/html; charset=UTF-8');
          response.setHeader('Cache-Control', 'no-store');
          response.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'sha256-orVLP1U0khiWFGq2MIKQmwDr3F8H8V0NF9GxPw9wWzg=' 'sha256-edI4InSzyJusCP3cJBURf8bDvtntzYmkdDoMz8uemCA='; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
          response.setHeader('Referrer-Policy', 'no-referrer');
          response.setHeader('X-Frame-Options', 'DENY');
          response.setHeader('X-Content-Type-Options', 'nosniff');
          response.setHeader('X-Robots-Tag', 'noindex, nofollow, nosnippet, noimageindex');
          response.end(request.method === 'HEAD' ? undefined : offline());
          return;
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
        || !/\/src\/(?:app\/portal-workspace\.tsx|layouts\/portal-layout\.tsx|features\/notifications\/use-(?:notification-inbox|inbox-realtime)\.ts)$/.test(file.replaceAll('\\', '/'))) {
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

function localTlsOrigin(value: string): boolean {
  return /^https:\/\/(?:localhost|127\.0\.0\.1|[a-z0-9][a-z0-9-]*\.localhost):[1-9][0-9]{0,4}$/.test(value)
    && applicationHost(value).length === 1;
}

function realtimeDevProxy(env: Record<string, string>, tls: boolean): Record<string, ProxyOptions> {
  const key = env.PORTAL_REALTIME_PUBLIC_KEY ?? '';
  const origin = env.APP_URL ?? '';
  if (env.PORTAL_REALTIME_COMPOSE_PROFILE !== 'realtime'
    || !/^[a-zA-Z0-9_-]{16,64}$/.test(key)
    || (!/^http:\/\/(localhost|127\.0\.0\.1):[1-9][0-9]{0,4}$/.test(origin) && !(tls && localTlsOrigin(origin)))) return {};

  const host = new URL(origin).host;
  const port = Number(host.split(':')[1]);
  if (port === 80 || port > 65535) return {};

  return {
    [`^/realtime/app/${key}(?:\\?|$)`]: {
      target: 'http://reverb:18080',
      ws: true,
      configure(proxy) {
        proxy.on('proxyReqWs', (request) => {
          request.removeHeader('cookie');
          request.removeHeader('authorization');
        });
      },
      rewrite: (path) => path.slice('/realtime'.length),
      bypass(request, response) {
        if (response || request.method !== 'GET' || request.headers.upgrade?.toLowerCase() !== 'websocket'
          || request.headers.host !== host || request.headers.origin !== origin) return false;
      },
    },
  };
}

export default defineConfig(({ command, mode }) => {
  const env = command === 'serve'
    ? loadEnv(mode, webRoot, ['APP_URL', 'VITE_API_PROXY_TARGET', 'VITE_DEV_POLLING', 'PORTAL_REALTIME_', 'PORTAL_DEV_TLS_DIR'])
    : {};

  const origin = env.APP_URL ?? '';
  const tlsDirectory = origin.startsWith('https://') ? env.PORTAL_DEV_TLS_DIR : undefined;
  if (tlsDirectory && !localTlsOrigin(origin)) {
    throw new Error('Docker dev TLS requires an exact localhost, *.localhost or 127.0.0.1 origin and its published port.');
  }
  const https = tlsDirectory ? readDevTls(tlsDirectory, new URL(origin).hostname) : undefined;

  const publicEnv = loadEnv(mode, webRoot, ['VITE_SUPPORT_EMAIL', 'VITE_BRAND_TAGLINE']);
  const contact = publicEnv.VITE_SUPPORT_EMAIL?.trim() ?? '';
  const supportEmail = contact.length <= 254 && /^[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,63}$/.test(contact)
    ? contact : '';

  const tagline = publicEnv.VITE_BRAND_TAGLINE?.trim() ?? '';
  const brandTagline = tagline.length <= 120 && !/[\p{Cc}\p{Cf}]/u.test(tagline) ? tagline : '';

  const logo = publicBrandLogo();
  return {
    define: {
      'import.meta.env.VITE_SUPPORT_EMAIL': JSON.stringify(supportEmail),
      'import.meta.env.VITE_BRAND_TAGLINE': JSON.stringify(brandTagline),
      'import.meta.env.PUBLIC_BRAND_LOGO': JSON.stringify(logo),
    },
    plugins: [portalStateReload(), tanstackRouter({ target: 'react', generatedRouteTree: './src/route-tree.gen.ts', quoteStyle: 'single', semicolons: true }), react(), tailwindcss(), portalInstallAssets(logo)],
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    test: {
      include: ['tests/**/*.{test,spec}.{ts,tsx}'],
      exclude: [...configDefaults.exclude, 'tests/e2e/**', 'tests/contract/**', 'tests/webkit/**'],
    },
    // The proxy and watcher are server-side; only approved public branding and support fields are explicitly exposed.
    envPrefix: [],
    base: command === 'build' ? '/portal-assets/' : '/',
    build: { manifest: 'manifest.json' },
    server: {
      host: '127.0.0.1',
      https,
      allowedHosts: applicationHost(env.APP_URL),
      watch: env.VITE_DEV_POLLING === 'true' ? { usePolling: true, interval: 300 } : undefined,
      // Keep the browser's Host so Laravel can verify the same-origin dev request.
      proxy: {
        ...realtimeDevProxy(env, https !== undefined),
        '^/(?:robots\\.txt|(?:[a-z][a-z0-9-]*/)?manifest\\.webmanifest)$': {
          target: env.VITE_API_PROXY_TARGET || 'http://127.0.0.1:19014',
          changeOrigin: false,
          headers: { 'x-forwarded-proto': https ? 'https' : 'http' },
        },
        '/api': {
          target: env.VITE_API_PROXY_TARGET || 'http://127.0.0.1:19014',
          changeOrigin: false,
          headers: { 'x-forwarded-proto': https ? 'https' : 'http' },
        },
      },
    },
  };
});
