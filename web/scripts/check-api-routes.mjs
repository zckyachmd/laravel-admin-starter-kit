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
  'POST /api/v1/auth/forgot-password',
  'POST /api/v1/auth/passkey-sign-in',
  'POST /api/v1/auth/passkey-sign-in-options',
  'POST /api/v1/auth/reset-password',
  'POST /api/v1/auth/two-factor-recovery',
  'GET /api/v1/users/{user}/custom-roles',
  'PUT /api/v1/users/{user}/custom-roles/{role}',
  'DELETE /api/v1/users/{user}/custom-roles/{role}',
]);
const flags = {
  TEAM_ACCESS_REQUESTS_ENABLED: 'true',
  TEAM_WORKSPACE_ENABLED: 'true',
  TEAM_MEMBER_ADMISSION_ENABLED: 'true',
  AUTH_TOTP_ENROLLMENT: 'true',
  AUTH_TOTP_BACKUP_CODES: 'true',
  AUTH_PASSKEY_ENABLED: 'true',
  AUTH_PASSKEY_SIGN_IN_ENABLED: 'true',
  AUTH_PASSKEY_ORIGIN: 'https://contract.example.test',
  AUTH_PASSKEY_RP_ID: 'contract.example.test',
  AUTH_PASSKEY_USER_HANDLE_SECRET: 'route-inventory-fixture-public-value',
  ACCOUNT_PASSWORD_RECOVERY_ENABLED: 'true',
  ACCOUNT_PASSWORD_RECOVERY_DELIVERY: 'configured_mail',
  ACCOUNT_PASSWORD_RECOVERY_MAILER: 'smtp',
  TEAM_INVITATIONS_MAILER: 'smtp',
  MAIL_MAILER: 'smtp',
  MAIL_HOST: 'smtp.example.test',
  MAIL_PORT: '587',
  PORTAL_ROLE_DEFINITIONS_ENABLED: 'true',
  PORTAL_ROLE_ASSIGNMENTS_ENABLED: 'true',
};

function difference(left, right) {
  return [...left].filter((value) => !right.has(value)).sort();
}

function inventory(env, cwd) {
  const entries = JSON.parse(execFileSync('php', ['artisan', 'route:list', '--path=api/v1', '--json', '-v'], {
    cwd, env, encoding: 'utf8',
  }));
  const routes = new Set();
  let strictCount = 0;
  for (const { method, uri, middleware } of entries) {
    if (!uri.startsWith('api/v1/')) continue;
    const verbs = method.split('|');
    for (const verb of verbs) {
      if (verb === 'HEAD' && verbs.includes('GET')) continue;
      const entry = `${verb} /${uri}`;
      if (routes.has(entry)) throw new Error(`Duplicate mounted operation: ${entry}`);
      const strict = middleware.some((name) => name === 'App\\Http\\Middleware\\RequireXsrfToken');
      if (strict) {
        if (!requiredXsrf.has(entry)) throw new Error(`Required X-XSRF-TOKEN is not declared in OpenAPI: ${entry}`);
        strictCount += 1;
      }
      routes.add(entry);
    }
  }
  return { routes, strictCount };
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
  const check = (name, expected, { routes: actual, strictCount }) => {
    const missing = difference(expected, actual);
    const extra = difference(actual, expected);
    if (missing.length || extra.length) {
      throw new Error(`${name}: expected but not mounted: ${missing.join(', ') || 'none'}; mounted but not expected: ${extra.join(', ') || 'none'}`);
    }
    console.log(`${name}: ${actual.size} Laravel operations match OpenAPI; ${strictCount} strict CSRF declarations checked`);
  };

  const staleOptIns = difference(configuredOnly, contract);
  if (staleOptIns.length) throw new Error(`Configured-only operations absent from OpenAPI: ${staleOptIns.join(', ')}`);

  check('Default profile', new Set(difference(contract, configuredOnly)), inventory(env, cwd));
  check('Configured profile', contract, inventory({ ...env, ...flags }, cwd));
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
