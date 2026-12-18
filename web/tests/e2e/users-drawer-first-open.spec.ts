import { fixtureId } from '../support/fixture-id';
import { writeFile } from 'node:fs/promises';
import { test, expect } from '../cross-app-test';

const prefix = process.env.CROSS_APP_PORTAL_PREFIX ? '/' + process.env.CROSS_APP_PORTAL_PREFIX : '';

for (const width of [320,390,1440]) test('first detail open keeps the same directory and scroll at '+width,async ({ page }) => {
  // At 390 px, force both a document scroll and an inner table scroll in the compact layout.
  await page.setViewportSize({width,height:width === 390 ? 420 : 500});
  await page.emulateMedia({reducedMotion:'no-preference'});
  const teamRows = Array.from({length:25},(_,i)=>({id:fixtureId(100+i),name:'Fixture user '+String(i).padStart(2,'0'),email:'fixture-'+i+'@example.test',is_admin:false,is_disabled:false,teams:[]}));
  await page.route(/\/api\/v1\/users(?:\?.*)?$/,route=>route.fulfill({json:{data:teamRows, meta:{current_page:1,last_page:1,per_page:25,total:25,next_cursor:null,prev_cursor:null,stats:{total:25,active:25,disabled:0,requires_setup:0}}}}));
  await page.route(`**/api/v1/users/${fixtureId(112)}`,async route=>{await new Promise(resolve=>setTimeout(resolve,400));await route.fulfill({json:{data:teamRows[12]}});});
  await page.goto(prefix + '/login?lang=en');
  await page.locator('[name=identifier]').fill('browser-fixture@example.test');
  await page.locator('[name=password]').fill(process.env.CROSS_APP_FIXTURE_PASSWORD!);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(page).toHaveURL(/dashboard/);
  await page.goto(prefix + '/users?lang=en');
  const bar = page.locator('.portal-route-progress');
  await expect(bar).toHaveAttribute('data-state', 'idle');
  const row = page.getByRole('button',{name:'Actions for Fixture user 12'});
  await row.scrollIntoViewIfNeeded();
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  const read = () => page.evaluate(() => {
    const directory = document.querySelector<HTMLElement>('.users-directory');
    const viewport = directory?.querySelector<HTMLElement>('.data-table-viewport');
    return {
      directory: directory?.dataset.motionFixture,
      top: viewport?.scrollTop,
      workspace: document.querySelector('.portal-content')?.scrollTop,
      document: window.scrollY,
      pending: !!document.querySelector('[data-workspace-route-pending]'),
    };
  });
  const original = await page.evaluate(() => {
    const dir = document.querySelector<HTMLElement>('.users-directory')!;
    const table = dir.querySelector<HTMLElement>('.data-table-viewport')!;
    dir.dataset.motionFixture = 'same';
    const bar = document.querySelector<HTMLElement>('.portal-route-progress')!;
    bar.dataset.drawerFixture = 'same';
    const routeProgress: string[] = [];
    const watchProgress = new MutationObserver(() => {
      const progress = document.querySelector<HTMLElement>('.portal-route-progress');
      if (progress !== bar || progress?.dataset.state !== 'idle') routeProgress.push(progress?.dataset.state ?? 'remounted');
    });
    watchProgress.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-state'] });
    (window as typeof window & { drawerProgress?: string[] }).drawerProgress = routeProgress;
    const samples: Array<{ at:number; directory?:string; scroll?:number; workspace?:number; document?:number; pending:boolean; drawerLeft?:number }> = [];
    const start=performance.now();
    function frame(){
      const director = document.querySelector<HTMLElement>('.users-directory');
      const viewport = director?.querySelector<HTMLElement>('.data-table-viewport');
      const drawer = document.querySelector<HTMLElement>('.user-detail-drawer');
      samples.push({
        at: Math.round(performance.now() - start),
        directory: director?.dataset.motionFixture,
        scroll: viewport?.scrollTop,
        workspace: document.querySelector('.portal-content')?.scrollTop,
        document: window.scrollY,
        pending: Boolean(document.querySelector('[data-workspace-route-pending]')),
        drawerLeft: drawer?.getBoundingClientRect().left,
      });
      if(performance.now()-start<650) requestAnimationFrame(frame);
    }
    (window as typeof window & { firstOpenSamples?: typeof samples }).firstOpenSamples=samples;
    requestAnimationFrame(frame);
    return {
      table: table.scrollTop,
      workspace: document.querySelector('.portal-content')?.scrollTop ?? 0,
      document: window.scrollY,
    };
  });
  expect(original.table).toBeGreaterThan(0);
  expect(width >= 1024 ? original.workspace : original.document).toBeGreaterThan(0);
  await row.click();
  await page.getByRole('menuitem',{name:'View details'}).click();
  const drawer=page.getByRole('dialog',{name:'User details'});
  await expect(drawer).toBeVisible();
  await expect(drawer.locator('[data-slot="skeleton"]').first()).toBeVisible();
  await expect(bar).toHaveAttribute('data-state', 'idle');
  const dir=process.env.FIRST_DRAWER_CAPTURE_DIR;
  if(dir) await page.screenshot({path:dir+'/opening-'+width+'.png',animations:'allow'});
  await expect(drawer.getByRole('heading',{name:'Fixture user 12'})).toBeVisible();
  if(dir) await page.screenshot({path:dir+'/ready-'+width+'.png',animations:'allow'});
  const state = await read();
  const samples = await page.evaluate(() => (window as typeof window & {
    firstOpenSamples?: Array<{ directory?: string; scroll?: number; workspace?: number; document?: number; pending: boolean }>;
  }).firstOpenSamples ?? []);
  if (dir) await writeFile(dir+'/motion-'+width+'.json', JSON.stringify({ width, original, state, samples }, null, 2));
  expect(state.directory).toBe('same');
  expect(state.top).toBe(original.table);
  expect(state.workspace).toBe(original.workspace);
  expect(state.document).toBe(original.document);
  expect(state.pending).toBe(false);
  expect(samples.length).toBeGreaterThan(4);
  expect(samples.every((sample) => !sample.pending && sample.directory === 'same'
    && sample.scroll === original.table && sample.workspace === original.workspace
    && sample.document === original.document)).toBe(true);
  await drawer.getByRole('button',{name:'Close user details'}).click();
  await expect(page).toHaveURL(/\/users\?lang=en$/);
  await expect(row).toBeFocused();
  await expect(bar).toHaveAttribute('data-drawer-fixture', 'same');
  await expect(bar).toHaveAttribute('data-state', 'idle');
  expect(await page.evaluate(() => (window as typeof window & { drawerProgress?: string[] }).drawerProgress)).toEqual([]);
  expect(await read()).toMatchObject({ top: original.table, workspace: original.workspace, document: original.document });
});
