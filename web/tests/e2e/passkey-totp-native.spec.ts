import { createHmac } from 'node:crypto';
import { expect, test, type Page } from '../cross-app-test';

test.skip(process.env.CROSS_APP_PASSKEY_TOTP !== 'true', 'Use the isolated localhost passkey fixture.');

async function post(page: Page, path: string, body: Record<string, unknown>) {
  return page.evaluate(async ({ path, body }) => {
    await fetch('/api/v1/auth/csrf');
    const token = document.cookie.split('; ').find((part) => part.startsWith('XSRF-TOKEN='))?.slice(11) ?? '';
    const expectedAccount = path === 'auth/logout' || path.startsWith('users/') || path.startsWith('account/factor-recovery/')
      ? String((await (await fetch('/api/v1/auth/session')).json()).data.id) : undefined;
    const response = await fetch(`/api/v1/${path}`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-XSRF-TOKEN': decodeURIComponent(token),
        ...(expectedAccount ? { 'X-Expected-Account': expectedAccount } : {}) },
      body: JSON.stringify(body),
    });
    return { status: response.status, data: response.status === 204 ? null : await response.json() };
  }, { path, body });
}

function authenticatorCode(secret: string, stepOffset = 0) {
  const digits = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = [...secret].map((character) => digits.indexOf(character).toString(2).padStart(5, '0')).join('');
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => Number.parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000) + stepOffset));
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

test('refresh resumes the real authenticator challenge; Back clears it', async ({ page }) => {
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD;
  if (!password) throw new Error('Missing disposable fixture.');
  const email = 'second-browser-fixture@example.test';
  await page.goto('/login?lang=en');
  expect((await post(page, 'auth/login', { email, password })).status).toBe(200);
  const enrollment = await post(page, 'account/totp-enrollment', { password });
  expect(enrollment.status).toBe(200);
  const { enrollment_id, secret } = enrollment.data.data;
  const setupProof = await post(page, 'account/totp-enrollment/verify', { enrollment_id, code: authenticatorCode(secret) });
  expect(setupProof.status).toBe(200);
  const recoveryCode = setupProof.data.data.codes[0] as string;
  expect((await post(page, 'account/totp-enrollment/confirm', { enrollment_id, backup_codes_saved: true })).status).toBe(204);
  expect((await post(page, 'auth/logout', {})).status).toBe(204);
  await page.goto('/login?lang=en');
  const heading = page.getByRole('heading', { name: 'Verify your identity' });
  async function begin() {
    await page.getByLabel('Email address or username').fill(email);
    await page.getByLabel('Password', { exact: true }).fill(password!);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(heading).toBeVisible();
  }
  await begin();
  await page.reload();
  await expect(heading).toBeVisible();
  const pending = await page.request.get('/api/v1/auth/session');
  expect(pending.status()).toBe(401);
  expect(await pending.json()).toEqual({ two_factor: true, recovery_code_available: true });
  await page.route('**/api/v1/auth/two-factor-challenge/cancel', (route) => route.fulfill({ status: 503 }));
  await page.getByRole('button', { name: 'Back to sign in' }).click();
  await expect(page.getByRole('alert')).toHaveText('Couldn’t leave verification. Try again.');
  await expect(heading).toBeVisible();
  await page.unroute('**/api/v1/auth/two-factor-challenge/cancel');
  await page.getByRole('button', { name: 'Back to sign in' }).click();
  await expect(page.getByLabel('Email address or username')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Email address or username')).toBeVisible();
  await begin();
  await page.reload();
  await expect(heading).toBeVisible();
  await page.getByRole('button', { name: 'Use a recovery code' }).click();
  await expect(page.getByLabel('Recovery code', { exact: true })).toBeVisible();
  await page.getByLabel('Recovery code', { exact: true }).fill(recoveryCode);
  await page.getByRole('button', { name: 'Verify', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard\?lang=en$/);
});

test('holder approves authenticator recovery with a request-bound native passkey', async ({ page, browser, baseURL }) => {
  test.skip(process.env.CROSS_APP_USER_FACTOR_RECOVERY !== 'true', 'Run with both disposable recovery and passkey fixture flags.');
  const password = process.env.CROSS_APP_FIXTURE_PASSWORD!;
  const separate = await browser.newContext({ baseURL });
  const holder = await separate.newPage();
  const cdp = await separate.newCDPSession(holder);
  await cdp.send('WebAuthn.enable');
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', { options: {
    protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true,
    isUserVerified: true, automaticPresenceSimulation: true,
  } });
  async function confirmTotp(tab: Page, offset = 0) {
    const { data, status } = await post(tab, 'account/totp-enrollment', { password });
    expect(status).toBe(200);
    const { enrollment_id, secret } = data.data;
    const proof = await post(tab, 'account/totp-enrollment/verify', { enrollment_id, code: authenticatorCode(secret, offset) });
    expect(proof.status).toBe(200);
    expect((await post(tab, 'account/totp-enrollment/confirm', { enrollment_id, backup_codes_saved: true })).status).toBe(204);
    return secret as string;
  }

  try {
    await page.goto('/login');
    expect((await post(page, 'auth/login', { email: 'browser-fixture@example.test', password })).status).toBe(200);
    // Use the previous timestep for setup, leaving a fresh current code for the operator confirmation.
    const operatorSecret = await confirmTotp(page, -1);

    await holder.goto('/login');
    expect((await post(holder, 'auth/login', { email: 'browser-member@example.test', password })).status).toBe(200);
    const session = await holder.request.get('/api/v1/auth/session');
    const target = (await session.json()).data.id as number;
    const enroll = await post(holder, 'account/passkeys/enrollment-options', { password });
    expect(enroll.status).toBe(200);
    const credential = await holder.evaluate(async (options) => {
      const result = await navigator.credentials.create({ publicKey: PublicKeyCredential.parseCreationOptionsFromJSON(options) });
      if (!(result instanceof PublicKeyCredential)) throw new Error('missing fixture passkey');
      return result.toJSON();
    }, enroll.data.options);
    expect((await post(holder, 'account/passkeys', { name: 'Independent fixture key', credential })).status).toBe(204);
    await confirmTotp(holder);

    const operatorUrl = 'users/' + target + '/security-recovery';
    const started = await post(page, operatorUrl + '/requests', { factor: 'totp' });
    expect(started.status).toBe(202);
    expect(started.data.data.approved).toBe(false);
    const approvalId = started.data.data.id as string;
    const body = { approval_id: approvalId, password, totp_code: authenticatorCode(operatorSecret),
      reason: 'account_recovery', reason_detail: 'Synthetic retained-passkey case.' };
    expect((await post(page, operatorUrl + '/disable-totp', body)).status).toBe(409);

    const ownerUrl = 'account/factor-recovery/' + approvalId;
    const pending = await holder.request.get('/api/v1/account/factor-recovery');
    expect((await pending.json()).data).toContainEqual(expect.objectContaining({ id: approvalId, approved: false }));
    const generic = await post(holder, 'account/passkeys/verification-options', {});
    const scoped = await post(holder, ownerUrl + '/passkey-options', {});
    expect(generic.status).toBe(200);
    expect(scoped.status).toBe(200);
    expect(scoped.data.options.userVerification).toBe('required');
    async function assertWithKey(options: unknown) {
      return holder.evaluate(async (raw) => {
        const key = await navigator.credentials.get({ publicKey: PublicKeyCredential.parseRequestOptionsFromJSON(raw) });
        if (!(key instanceof PublicKeyCredential)) throw new Error('missing virtual assertion');
        return key.toJSON();
      }, options as Parameters<typeof PublicKeyCredential.parseRequestOptionsFromJSON>[0]);
    }
    expect((await post(holder, ownerUrl + '/approve-passkey', { credential: await assertWithKey(generic.data.options) })).status).toBe(422);
    await holder.goto('/account?lang=en#account-security');
    const panel = holder.getByRole('region', { name: 'Sign-in recovery requests' });
    await panel.getByRole('button', { name: 'Review approval' }).click();
    const approvedByBrowser = holder.waitForResponse((response) => new URL(response.url()).pathname === '/api/v1/' + ownerUrl + '/approve-passkey');
    await panel.getByRole('button', { name: 'Approve with a passkey' }).click();
    expect((await approvedByBrowser).status()).toBe(204);
    await expect(panel.getByText('Approved; waiting for your administrator')).toBeVisible();

    const approved = await post(page, operatorUrl + '/requests', { factor: 'totp' });
    expect(approved.data.data).toMatchObject({ id: approvalId, approved: true });
    expect((await post(page, operatorUrl + '/disable-totp', { ...body, totp_code: authenticatorCode(operatorSecret) })).status).toBe(204);
    expect((await holder.request.get('/api/v1/auth/session')).status()).toBe(401);
    expect((await page.request.get('/api/v1/auth/session')).status()).toBe(200);
    expect((await post(holder, 'auth/login', { email: 'browser-member@example.test', password })).data.two_factor).not.toBe(true);
    const remaining = await holder.request.get('/api/v1/account/passkeys');
    expect((await remaining.json()).data).toHaveLength(1);
  } finally {
    await cdp.send('WebAuthn.removeVirtualAuthenticator', { authenticatorId });
    await cdp.detach();
    await separate.close();
  }
});
