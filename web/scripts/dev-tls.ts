import { createPrivateKey, X509Certificate } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { isIP } from 'node:net';
import { join } from 'node:path';
import { createSecureContext } from 'node:tls';

const help = 'Regenerate the dev cert and key in .env.compose.dev.tls as described in docs/development/docker.md.';

function fail(reason: string): never {
  throw new Error(`Docker dev HTTPS not started: ${reason} ${help}`);
}

export function readDevTls(directory: string, hostname: string, now = Date.now()) {
  let cert: Buffer;
  let key: Buffer;
  try {
    cert = readFileSync(join(directory, 'cert.pem'));
    key = readFileSync(join(directory, 'key.pem'));
  } catch {
    fail('cert.pem and key.pem must exist and be readable.');
  }

  let certificate: X509Certificate;
  let privateKey: ReturnType<typeof createPrivateKey>;
  try {
    certificate = new X509Certificate(cert);
    privateKey = createPrivateKey(key);
  } catch {
    fail('cert.pem or key.pem is not a valid PEM certificate or private key.');
  }

  if (!certificate.checkPrivateKey(privateKey)) fail('cert.pem and key.pem do not match.');
  if (now < certificate.validFromDate.getTime()) fail('certificate is not valid yet.');
  if (now > certificate.validToDate.getTime()) fail('certificate has expired.');

  const matches = isIP(hostname)
    ? certificate.checkIP(hostname)
    : certificate.checkHost(hostname, { subject: 'never', wildcards: false });
  if (!matches) fail('certificate SAN does not match the APP_URL hostname.');

  try {
    createSecureContext({ cert, key });
  } catch {
    fail('certificate or key cannot be used for TLS.');
  }

  return { cert, key };
}
