import { execFileSync } from 'node:child_process';
import { X509Certificate } from 'node:crypto';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readDevTls } from '../../scripts/dev-tls.ts';

let root: string;
const hostname = 'starter.localhost';

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'starter-dev-tls-'));
  execFileSync('openssl', [
    'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1',
    '-subj', `/CN=${hostname}`, '-addext', `subjectAltName=DNS:${hostname}`,
    '-keyout', join(root, 'key.pem'), '-out', join(root, 'cert.pem'),
  ], { stdio: 'ignore' });
});

afterAll(() => {
  if (root) rmSync(root, { recursive: true, force: true });
});

describe('Docker dev TLS preflight', () => {
  it('accepts a matching pair with the exact requested SAN in its validity window', () => {
    expect(readDevTls(root, hostname).cert).toEqual(readFileSync(join(root, 'cert.pem')));
    expect(() => readDevTls(root, 'other.localhost')).toThrow('SAN does not match');
  });

  it('rejects missing, malformed and mismatched files without printing their contents', () => {
    const temp = join(root, 'invalid');
    mkdirSync(temp);
    expect(() => readDevTls(temp, hostname)).toThrow('must exist and be readable');
    writeFileSync(join(temp, 'cert.pem'), 'synthetic-invalid-cert');
    writeFileSync(join(temp, 'key.pem'), readFileSync(join(root, 'key.pem')));
    expect(() => readDevTls(temp, hostname)).toThrow('not a valid PEM');
    writeFileSync(join(temp, 'cert.pem'), readFileSync(join(root, 'cert.pem')));
    execFileSync('openssl', ['genpkey', '-algorithm', 'RSA', '-out', join(temp, 'key.pem')], { stdio: 'ignore' });
    expect(() => readDevTls(temp, hostname)).toThrow('do not match');
  });

  it('rejects certificates outside their validity window', () => {
    const cert = new X509Certificate(readFileSync(join(root, 'cert.pem')));
    expect(() => readDevTls(root, hostname, cert.validFromDate.getTime() - 1)).toThrow('not valid yet');
    expect(() => readDevTls(root, hostname, cert.validToDate.getTime() + 1)).toThrow('has expired');
  });
});
