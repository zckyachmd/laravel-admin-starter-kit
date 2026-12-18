import { fixtureId } from '../support/fixture-id';
import { test, expect } from '../cross-app-test';
for (const width of [1440,390,320]) test('R11 directory and permissions at '+width, async ({ page }) => {
  await page.setViewportSize({ width, height: 830 });
  await page.emulateMedia({ colorScheme:width>400?'light':'dark', reducedMotion:'reduce' });
  await page.goto('/login?lang=en');
  await page.locator('[name=identifier]').fill('browser-fixture@example.test');
  await page.locator('[name=password]').fill(process.env.CROSS_APP_FIXTURE_PASSWORD!);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(page).toHaveURL(/dashboard/);
  await page.goto('/users?lang=en&q=Browser+Fixture+Member');
  const row=page.getByRole('row').filter({hasText:'Browser Fixture Member'}).first();
  await expect(row).toBeVisible();
  const dir=process.env.R11_CAPTURE_DIR;
  if (dir) await page.screenshot({path:dir+'/directory-'+width+'.png'});
  const actions = row.getByRole('button',{name:'Actions for Browser Fixture Member'});
  await actions.click();
  await page.getByRole('menuitem',{name:'View details'}).click();
  const drawer=page.getByRole('dialog',{name:'User details'});
  await expect(drawer.getByRole('heading',{name:'Browser Fixture Member'})).toBeVisible();
  if (dir) await page.screenshot({path:dir+'/drawer-'+width+'.png'});
  if(process.env.R11_BASELINE) return;
  await expect(drawer.getByRole('heading', { name: 'Sign-in access' })).toBeVisible();
  await expect(drawer.getByText('Active', { exact:true })).toBeVisible();
  await expect(drawer.getByRole('button',{name:'Deactivate',exact:true})).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
  await drawer.getByRole('button',{name:'Close user details'}).click();
  await actions.click();
  await page.getByRole('menuitem',{name:'Manage roles'}).click();
  await expect(page).toHaveURL(/\/roles\?[^#]*user=/);
  await expect(drawer).toHaveCount(0);
});

test('disabled account can be reactivated in Overview using the existing audited action', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 830 });
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await page.goto('/login?lang=en');
  await page.locator('[name=identifier]').fill('browser-fixture@example.test');
  await page.locator('[name=password]').fill(process.env.CROSS_APP_FIXTURE_PASSWORD!);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(page).toHaveURL(/dashboard/);
  await page.goto('/users?lang=en&q=Browser+Fixture+Member');
  const actions = page.getByRole('button',{name:'Actions for Browser Fixture Member'});
  const row = page.getByRole('row').filter({has:actions});
  const capture = process.env.R11_CAPTURE_DIR;
  async function confirm(action: 'Activate' | 'Deactivate') {
    const dialog=page.getByRole('dialog',{name:action+'?'});
    await dialog.getByLabel('Reason category').click();
    await page.getByRole('option',{name:'Account security'}).click();
    await dialog.getByRole('textbox',{name:'Reason',exact:true}).fill('Isolated fixture validation.');
    await dialog.getByRole('button',{name:action,exact:true}).click();
    await expect(dialog).toHaveCount(0);
  }
  await actions.click();
  await page.getByRole('menuitem',{name:'Deactivate',exact:true}).click();
  await confirm('Deactivate');
  await expect(row.locator('[data-column=status]')).toHaveText('Disabled');
  await actions.click();
  await page.getByRole('menuitem',{name:'View details'}).click();
  const drawer = page.getByRole('dialog',{name:'User details'});
  const activation = drawer.getByRole('button',{name:'Activate',exact:true});
  await expect(activation).toBeVisible();
  if(capture) await page.screenshot({path:capture+'/disabled-overview-390.png'});
  await activation.click();
  const modal=page.getByRole('dialog',{name:'Activate?'});
  await expect(modal.getByText('Previous sessions are not restored.',{exact:false})).toBeVisible();
  if(capture) await page.screenshot({path:capture+'/reactivate-390.png'});
  await confirm('Activate');
  await expect(drawer.getByText('Active',{exact:true})).toBeVisible();
  await expect(activation).toHaveCount(0);
  await expect(drawer.getByRole('button',{name:'Deactivate',exact:true})).toHaveCount(0);
  await drawer.getByRole('button',{name:'Close user details'}).click();
  await expect(row.locator('[data-column=status]')).toHaveText('Active');
});

test('Teams menu uses navigation policy and routes directly without changing scope', async ({ page }) => {
  let hasTeams = false;
  let scopeWrites = 0;
  await page.route('**/api/v1/auth/session', async (route) => {
    const response = await route.fetch();
    if (!response.ok()) return route.fulfill({ response });
    const session = await response.json();
    if (!session.data) return route.fulfill({ response });
    session.data.teams = hasTeams ? [{ id: fixtureId(3), name: 'Operations' }] : [];
    await route.fulfill({ response, json: session });
  });
  page.on('request', (request) => { if(/\/api\/v1\/.*teams?/.test(request.url()) && request.method() !== 'GET') scopeWrites++; });
  await page.goto('/login?lang=en');
  await page.locator('[name=identifier]').fill('browser-fixture@example.test');
  await page.locator('[name=password]').fill(process.env.CROSS_APP_FIXTURE_PASSWORD!);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(page).toHaveURL(/dashboard/);
  await page.goto('/users?lang=en');
  const actions = page.getByRole('button',{name:'Actions for Browser Fixture Member'});
  await actions.click();
  await expect(page.getByRole('menuitem',{name:'Team memberships',exact:true})).toHaveCount(0);
  hasTeams = true;
  await page.goto('/users?lang=en');
  await actions.click();
  await page.getByRole('menuitem',{name:'Team memberships',exact:true}).click();
  await expect(page).toHaveURL((url) => url.pathname === '/teams'
    && url.searchParams.get('lang') === 'en' && url.searchParams.get('q') === 'Browser Fixture Member');
  await expect(page.getByRole('heading',{name:'Teams',exact:true})).toBeVisible();
  await expect(page.getByText('Use the workspace switcher to choose a team.')).toBeVisible();
  await expect(page.getByRole('dialog',{name:'User details'})).toHaveCount(0);
  expect(scopeWrites).toBe(0);

  await page.route('**/api/v1/auth/team', async (route) => {
    expect(route.request().method()).toBe('PUT');
    expect(route.request().postDataJSON()).toEqual({ team_id: fixtureId(3) });
    await route.fulfill({ json: { data: {
      active_team_id: fixtureId(3),
      active_team_name: 'Operations',
      active_team_read_only: false,
      navigation: { users: true },
    } } });
  });
  await page.route(`**/api/v1/teams/${fixtureId(3)}/users?*`, async (route) => {
    const url = new URL(route.request().url());
    expect(url.searchParams.get('q')).toBe('Browser Fixture Member');
    await route.fulfill({ json: {
      data: [{ id: fixtureId(42), name: 'Browser Fixture Member', email: 'browser-member@example.test' }],
      meta: { current_page: 1, last_page: 1, per_page: 25, total: 1, can_manage_access: false },
    } });
  });
  await page.getByRole('button', { name: /Switch team/ }).click();
  await page.getByRole('button', { name: 'Operations', exact: true }).click();
  await expect(page.getByRole('heading', { name: /Team members.*Operations/ })).toBeVisible();
  await expect(page.getByRole('searchbox', { name: 'Search name or email' })).toHaveValue('Browser Fixture Member');
  await expect(page.getByText('browser-member@example.test', { exact: true })).toBeVisible();
  expect(scopeWrites).toBe(1);
});
