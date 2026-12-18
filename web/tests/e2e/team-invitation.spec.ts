import { expect, test } from '../cross-app-test';

const token = 'a'.repeat(64);
const invitationPath = '/accept-team-invitation';

for (const decision of ['accept', 'decline'] as const) {
  test(`${decision}s an invitation only after an explicit click and never leaves a token in history`, async ({ page }) => {
    let decisions = 0;
    await page.route('**/api/v1/auth/team-invitations/context', async (route) => {
      expect(route.request().method()).toBe('POST');
      expect(route.request().postDataJSON()).toEqual({ token });
      expect(route.request().headers().referer).toBeUndefined();
      expect(route.request().headers()['x-xsrf-token']).toBeTruthy();
      await route.fulfill({ json: { data: { team_name: 'Design team', expires_at: '2030-01-01T12:00:00Z' } } });
    });
    await page.route(`**/api/v1/auth/team-invitations/${decision}`, async (route) => {
      decisions++;
      expect(route.request().postDataJSON()).toEqual({ token });
      await route.fulfill({ status: 204 });
    });

    await page.goto(`${invitationPath}?lang=en#token=${token}`);
    await expect(page).toHaveURL(/\/accept-team-invitation\?lang=en$/);
    await expect(page.getByText('Design team', { exact: true })).toBeVisible();
    expect(decisions).toBe(0);
    await page.getByRole('button', { name: `${decision === 'accept' ? 'Accept' : 'Decline'} invitation` }).click();
    await expect(page.getByRole('button', { name: 'Back', exact: true })).toBeFocused();
    expect(decisions).toBe(0);
    await page.getByRole('button', { name: decision === 'accept' ? 'Confirm and join' : 'Confirm decline', exact: true }).click();
    await expect(page.getByRole('status')).toContainText(decision === 'accept' ? 'Invitation accepted' : 'Invitation declined');
    expect(decisions).toBe(1);
    await expect(page.getByRole('button', { name: 'Accept invitation' })).toHaveCount(0);
    expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage, history.state]))).not.toContain(token);
    await page.reload();
    await expect(page.getByRole('alert')).toContainText('We couldn’t open this invitation');
    expect(decisions).toBe(1);
  });
}

test('signed-out and mismatched accounts get generic recovery without disclosing team details', async ({ page }) => {
  await page.route('**/api/v1/auth/team-invitations/context', (route) => route.fulfill({
    status: 401, json: { message: 'Unauthorized', team_name: 'Never expose this' },
  }));
  await page.goto(`${invitationPath}?lang=id#token=${token}`);
  await expect(page).toHaveURL(/\/accept-team-invitation\?lang=id$/);
  await expect(page.getByRole('status')).toContainText('buka kembali tautan undangan asli');
  await expect(page.getByText('Never expose this')).toHaveCount(0);
  await page.getByRole('link', { name: 'Masuk', exact: true }).click();
  await expect(page).toHaveURL(/\/login\?lang=id$/);
  expect(await page.evaluate(() => JSON.stringify(history.state))).not.toContain(token);

  await page.unroute('**/api/v1/auth/team-invitations/context');
  await page.route('**/api/v1/auth/team-invitations/context', (route) => route.fulfill({
    status: 422, json: { message: 'Private error details' },
  }));
  await page.goto(`${invitationPath}?lang=en#token=${token}`);
  await expect(page.getByRole('alert')).toContainText('intended for another account');
  await expect(page.getByText('Private error details')).toHaveCount(0);
});
