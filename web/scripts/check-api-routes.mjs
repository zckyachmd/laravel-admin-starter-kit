import console from 'node:console';
import process from 'node:process';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, URL } from 'node:url';
import ts from 'typescript';

const methods = new Set(['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace']);
const generated = new URL('../src/lib/api/generated/v1.d.ts', import.meta.url);
const source = ts.createSourceFile('v1.d.ts', readFileSync(generated, 'utf8'), ts.ScriptTarget.Latest, false);
const findInterface = (name) => source.statements.find((node) => ts.isInterfaceDeclaration(node) && node.name.text === name);
const paths = findInterface('paths');
const operations = findInterface('operations');
if (!paths || !operations) throw new Error('Generated OpenAPI interfaces were not found. Run npm run api:generate.');

const property = (type, name) => type && ts.isTypeLiteralNode(type)
  ? type.members.find((member) => member.name?.text === name)
  : undefined;
const contract = new Set();
const requiredXsrf = new Set();
for (const path of paths.members) {
  if (!path.name || !ts.isStringLiteral(path.name) || !path.type || !ts.isTypeLiteralNode(path.type)) continue;
  for (const operation of path.type.members) {
    if (!operation.name || !ts.isIdentifier(operation.name) || !operation.type
      || operation.type.kind === ts.SyntaxKind.NeverKeyword || !methods.has(operation.name.text)) continue;
    const entry = `${operation.name.text.toUpperCase()} ${path.name.text}`;
    contract.add(entry);
    const index = ts.isIndexedAccessTypeNode(operation.type) ? operation.type.indexType : undefined;
    const operationName = index && ts.isLiteralTypeNode(index) && ts.isStringLiteral(index.literal) ? index.literal.text : undefined;
    const type = operations.members.find((member) => member.name?.text === operationName)?.type;
    const header = property(property(type, 'parameters')?.type, 'header');
    const token = property(header?.type, 'X-XSRF-TOKEN');
    if (header && !header.questionToken && token && !token.questionToken) requiredXsrf.add(entry);
  }
}

const strictCsrfMiddleware = 'App\\Http\\Middleware\\RequireXsrfToken';
const nativeCsrfMiddleware = 'Illuminate\\Foundation\\Http\\Middleware\\PreventRequestForgery';
// These existing session writes use Laravel's native middleware without an additional strict guard.
const nativeOnlyXsrf = new Set([
  'POST /api/v1/auth/login',
  'POST /api/v1/auth/logout',
  'PATCH /api/v1/account/profile',
  'PUT /api/v1/account/password',
]);

const configuredOnly = new Set([
  'GET /api/v1/teams/{team}/users/admission',
  'POST /api/v1/teams/{team}/users/admissions',
  'POST /api/v1/teams/{team}/users/invitations',
  'POST /api/v1/team-administration/{team}/invitations',
  'POST /api/v1/auth/team-invitations/context',
  'POST /api/v1/auth/team-invitations/accept',
  'POST /api/v1/auth/team-invitations/decline',
  'GET /api/v1/teams/{team}/users',
  'GET /api/v1/teams/{team}/users/export',
  'GET /api/v1/teams/{team}/roles',
  'POST /api/v1/teams/{team}/roles',
  'PATCH /api/v1/teams/{team}/roles/{role}',
  'GET /api/v1/teams/{team}/users/{user}/role-assignment',
  'PUT /api/v1/teams/{team}/users/{user}/role-assignment',
  'DELETE /api/v1/teams/{team}/users/{user}',
  'GET /api/v1/teams/{team}/activity',
  'POST /api/v1/teams/{team}/activity/visits',
  'GET /api/v1/teams/{team}/audit-trail',
  'GET /api/v1/teams/{team}/notifications',
  'PATCH /api/v1/teams/{team}/notifications/{notification}/read',
  'POST /api/v1/teams/{team}/notifications/broadcast-auth',
  'POST /api/v1/teams/{team}/notifications/presentation',
  'PUT /api/v1/auth/team',
  'GET /api/v1/auth/access-request/teams',
  'GET /api/v1/teams/{team}/access-requests',
  'POST /api/v1/teams/{team}/access-requests/{accessRequest}/resolve',
  'GET /api/v1/access/roles',
  'POST /api/v1/access/roles',
  'PATCH /api/v1/access/roles/{role}',
  'GET /api/v1/account/passkeys',
  'POST /api/v1/account/passkeys',
  'POST /api/v1/account/passkeys/enrollment-options',
  'POST /api/v1/account/passkeys/verification-options',
  'POST /api/v1/account/passkeys/verify',
  'DELETE /api/v1/account/passkeys/{key}',
  'DELETE /api/v1/account/totp',
  'POST /api/v1/account/totp-enrollment',
  'DELETE /api/v1/account/totp-enrollment',
  'POST /api/v1/account/totp-enrollment/confirm',
  'POST /api/v1/account/totp-enrollment/verify',
  'POST /api/v1/account/totp-recovery-codes',
  'POST /api/v1/auth/register',
  'POST /api/v1/auth/forgot-password',
  'POST /api/v1/auth/passkey-sign-in',
  'POST /api/v1/auth/passkey-sign-in-options',
  'POST /api/v1/auth/reset-password',
  'GET /api/v1/users/{user}/custom-roles',
  'PUT /api/v1/users/{user}/custom-roles/{role}',
  'DELETE /api/v1/users/{user}/custom-roles/{role}',
]);
const flags = {
  TEAM_ACCESS_REQUESTS_ENABLED: 'true',
  TEAM_WORKSPACE_ENABLED: 'true',
  TEAM_MEMBER_ADMISSION_ENABLED: 'true',
  AUTH_REGISTRATION_ENABLED: 'true',
  AUTH_TOTP_ENABLED: 'true',
  AUTH_PASSKEY_ENABLED: 'true',
  AUTH_PASSKEY_USER_HANDLE_SECRET: 'route-inventory-fixture-public-value',
  ACCOUNT_PASSWORD_RECOVERY_ENABLED: 'true',
  MAIL_MAILER: 'smtp',
  MAIL_HOST: 'smtp.example.test',
  MAIL_PORT: '587',
  ROLE_DEFINITIONS_ENABLED: 'true',
  ROLE_ASSIGNMENTS_ENABLED: 'true',
};

function difference(left, right) {
  return [...left].filter((value) => !right.has(value)).sort();
}

function isTeamOperation(entry) {
  const path = entry.slice(entry.indexOf(' ') + 1);
  return path.startsWith('/api/v1/teams/{team}/')
    || path.startsWith('/api/v1/team-administration/')
    || path.startsWith('/api/v1/auth/team-invitations/')
    || path === '/api/v1/auth/team'
    || path === '/api/v1/auth/access-request/teams';
}

// Resolve through the HTTP kernel's real router groups and route exclusions.
const runtimeRoutes = String.raw`
  require 'vendor/autoload.php';
  $app = require 'bootstrap/app.php';
  $app->make(Illuminate\Contracts\Http\Kernel::class);
  $app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
  $router = $app['router'];
  $entries = [];
  foreach ($router->getRoutes() as $route) {
      $uri = $route->uri();
      if (!str_starts_with($uri, 'api/v1/')) {
          continue;
      }
      $entries[] = [
          'method' => implode('|', $route->methods()),
          'uri' => $uri,
          'middleware' => array_values(array_filter($router->gatherRouteMiddleware($route), 'is_string')),
      ];
  }
  echo json_encode([
      'cached' => $app->routesAreCached(),
      'teams' => $app['config']->get('permission.teams') === true,
      'entries' => $entries,
  ], JSON_THROW_ON_ERROR);
`;

function inventory(env, cwd, expectCache) {
  const { entries, cached, teams } = JSON.parse(execFileSync('php', ['-r', runtimeRoutes], { cwd, env, encoding: 'utf8' }));
  if (cached !== expectCache) throw new Error('Laravel route cache was not in the expected state.');
  const routes = new Set();
  let strictCount = 0;
  let nativeCount = 0;
  for (const { method, uri, middleware } of entries) {
    if (!uri.startsWith('api/v1/')) continue;
    const verbs = method.split('|');
    for (const verb of verbs) {
      if (verb === 'HEAD' && verbs.includes('GET')) continue;
      const entry = `${verb} /${uri}`;
      if (routes.has(entry)) throw new Error(`Duplicate mounted operation: ${entry}`);
      const strict = middleware.includes(strictCsrfMiddleware);
      const native = middleware.includes(nativeCsrfMiddleware);
      const declared = requiredXsrf.has(entry);
      if (strict) {
        if (!declared) throw new Error(`Required X-XSRF-TOKEN is not declared in OpenAPI: ${entry}`);
        if (nativeOnlyXsrf.has(entry)) throw new Error(`Stale native-only CSRF exception: ${entry}`);
        strictCount += 1;
      } else if (declared) {
        if (!nativeOnlyXsrf.has(entry) || !native) {
          throw new Error(`OpenAPI requires X-XSRF-TOKEN but the expected middleware is missing: ${entry}`);
        }
        nativeCount += 1;
      }
      routes.add(entry);
    }
  }
  return { routes, strictCount, nativeCount, teams };
}

const scratch = mkdtempSync(join(tmpdir(), 'starter-contract-'));
try {
  const env = {
    PATH: process.env.PATH ?? '/usr/bin:/bin',
    HOME: scratch,
    TMPDIR: scratch,
    APP_ENV: 'testing',
    APP_DEBUG: 'false',
    APP_URL: 'https://contract.example.test',
    APP_KEY: 'base64:YWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWE=',
    APP_CONFIG_CACHE: join(scratch, 'config.php'),
    APP_ROUTES_CACHE: join(scratch, 'routes.php'),
    APP_EVENTS_CACHE: join(scratch, 'events.php'),
    APP_PACKAGES_CACHE: join(scratch, 'packages.php'),
    APP_SERVICES_CACHE: join(scratch, 'services.php'),
    LARAVEL_STORAGE_PATH: scratch,
    DB_CONNECTION: 'sqlite',
    DB_DATABASE: ':memory:',
    QUEUE_CONNECTION: 'database',
    CACHE_STORE: 'database',
    SESSION_DRIVER: 'database',
    SESSION_SECURE_COOKIE: 'true',
    MAIL_MAILER: 'array',
  };
  const cwd = fileURLToPath(new URL('../../api/', import.meta.url));
  if (['.env', '.env.testing'].some((name) => existsSync(join(cwd, name)))) {
    throw new Error('Run route inventory from a disposable checkout without API environment files.');
  }
  const check = (name, expected, { routes: actual, strictCount, nativeCount }) => {
    const missing = difference(expected, actual);
    const extra = difference(actual, expected);
    if (missing.length || extra.length) {
      throw new Error(`${name}: expected but not mounted: ${missing.join(', ') || 'none'}; mounted but not expected: ${extra.join(', ') || 'none'}`);
    }
    console.log(`${name}: ${actual.size} Laravel operations match OpenAPI; ${strictCount} strict and ${nativeCount} native-only CSRF declarations checked`);
  };

  const staleOptIns = difference(configuredOnly, contract);
  if (staleOptIns.length) throw new Error(`Configured-only operations absent from OpenAPI: ${staleOptIns.join(', ')}`);

  const staleNativeOnly = difference(nativeOnlyXsrf, requiredXsrf);
  if (staleNativeOnly.length) throw new Error(`Native-only operations missing required OpenAPI headers: ${staleNativeOnly.join(', ')}`);

  function checkProfile(name, expected, profile) {
    const uncached = inventory(profile, cwd, false);
    // A derived app may switch off Spatie Teams before its first install.
    const wanted = uncached.teams ? expected : new Set([...expected].filter((entry) => !isTeamOperation(entry)));
    check(`${name} (uncached)`, wanted, uncached);
    const cached = { ...profile, APP_ROUTES_CACHE: join(scratch, `${name}.routes.php`) };
    execFileSync('php', ['artisan', 'route:cache', '--no-interaction'], { cwd, env: cached, encoding: 'utf8' });
    const cachedRoutes = inventory(cached, cwd, true);
    if (cachedRoutes.teams !== uncached.teams) throw new Error(`${name}: route cache changed the Teams mode`);
    check(`${name} (route cache)`, wanted, cachedRoutes);
  }

  checkProfile('Default profile', new Set(difference(contract, configuredOnly)), env);
  checkProfile('Configured profile', contract, { ...env, ...flags });
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
