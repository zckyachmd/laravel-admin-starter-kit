import { createHmac } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';

test.skip(process.env.CROSS_APP_PASSKEY_TOTP !== 'true', 'Use the isolated localhost passkey fixture.');

async function post(page: Page, path: string, body: Record<string, unknown>) {
  return page.evaluate(async ({ path, body }) => {
    await fetch('/api/v1/auth/csrf');
    const token = document.cookie.split('; ').find((part) => part.startsWith('XSRF-TOKEN='))?.slice(11) ?? '';
    const response = await fetch(`/api/v1/${path}`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-XSRF-TOKEN': decodeURIComponent(token) },
      body: JSON.stringify(body),
    });
    return { status: response.status, data: response.status === 204 ? null : await response.json() };
  }, { path, body });
}

function authenticatorCode(secret: string) {
  const digits = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = [...secret].map((character) => digits.indexOf(character).toString(2).padStart(5, '0')).join('');
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => Number.parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const mac = createHmac('sha1', key).update(counter).digest();
  const offset = mac.readUInt8(mac.length - 1) & 15;
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

test('a user-verified passkey signs in a real TOTP account, while password still challenges', async ({ page, context }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Missing disposable fixture.');
  const user = { email: 'browser-fixture@example.test', password };
  const cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', { options: {
    protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true,
    isUserVerified: true, automaticPresenceSimulation: true,
  } });

  try {
    await page.goto('/login');
    expect((await post(page, 'auth/login', user)).status).toBe(200);

    const options = await post(page, 'account/passkeys/enrollment-options', { password });
    expect(options.status).toBe(200);
    const key = await page.evaluate(async (raw) => {
      const publicKey = PublicKeyCredential.parseCreationOptionsFromJSON(raw);
      const credential = await navigator.credentials.create({ publicKey });
      if (!(credential instanceof PublicKeyCredential)) throw new Error('Virtual authenticator did not create a credential.');
      return credential.toJSON();
    }, options.data.options);
    expect((await post(page, 'account/passkeys', { name: 'Virtual fixture', credential: key })).status).toBe(204);

    const enrollment = await post(page, 'account/totp-enrollment', { password });
    expect(enrollment.status).toBe(200);
    const { enrollment_id, secret } = enrollment.data.data;
    expect((await post(page, 'account/totp-enrollment/verify', { enrollment_id, code: authenticatorCode(secret) })).status).toBe(200);
    expect((await post(page, 'account/totp-enrollment/confirm', { enrollment_id, backup_codes_saved: true })).status).toBe(204);
    expect((await post(page, 'auth/logout', {})).status).toBe(204);

    const challengeWithoutUv = await post(page, 'auth/passkey-sign-in-options', {});
    expect(challengeWithoutUv.status).toBe(200);
    expect(challengeWithoutUv.data.options.userVerification).toBe('required');
    await cdp.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: false });
    const unverified = await page.evaluate(async (raw) => {
      const publicKey = PublicKeyCredential.parseRequestOptionsFromJSON(raw);
      try {
        await navigator.credentials.get({ publicKey, signal: AbortSignal.timeout(1200) });
        return false;
      } catch {
        return true;
      }
    }, challengeWithoutUv.data.options);
    expect(unverified).toBe(true);
    expect((await page.request.get('/api/v1/auth/session')).status()).toBe(401);
    await cdp.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: true });

    await page.goto('/login?lang=en');
    await page.getByRole('button', { name: 'Sign in with a passkey' }).click();
    const authenticated = page.waitForResponse((response) => response.url().endsWith('/api/v1/auth/passkey-sign-in') && response.request().method() === 'POST');
    await page.getByRole('button', { name: 'Continue with passkey' }).click();
    expect((await authenticated).status()).toBe(204);
    await expect(page).toHaveURL(/\/dashboard\?lang=en$/);
    expect((await page.request.get('/api/v1/auth/session')).status()).toBe(200);
    expect((await post(page, 'account/passkeys/enrollment-options', {})).status).toBe(422);

    expect((await post(page, 'auth/logout', {})).status).toBe(204);
    const passwordSignIn = await post(page, 'auth/login', user);
    expect(passwordSignIn.status).toBe(200);
    expect(passwordSignIn.data.two_factor).toBe(true);
    expect((await page.request.get('/api/v1/auth/session')).status()).toBe(401);
  } finally {
    await cdp.send('WebAuthn.removeVirtualAuthenticator', { authenticatorId });
    await cdp.detach();
  }
});
