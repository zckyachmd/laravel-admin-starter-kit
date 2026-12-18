import { expect, test } from '../cross-app-test';

for (const width of [320, 390, 768, 1440]) {
  const touch = width < 1440;
  test.describe(`Users metric help at ${width}px`, () => {
    test.use({ viewport: { width, height: 844 }, isMobile: touch, hasTouch: touch, colorScheme: width === 390 ? 'dark' : 'light' });

    test('keeps the glyph compact and each help target usable without opening by default', async ({ page }, info) => {
      await page.goto('/login?lang=en');
      await page.getByLabel('Email address or username').fill('browser-fixture@example.test');
      await page.getByLabel('Password', { exact: true }).fill(process.env.CROSS_APP_FIXTURE_PASSWORD!);
      await page.getByRole('button', { name: 'Sign in', exact: true }).click();
      await expect(page).toHaveURL(/\/dashboard/, { timeout: 20_000 });
      await page.goto('/users?lang=en');
      const metrics = page.locator('.users-metrics');
      const active = metrics.getByRole('button', { name: 'About Active' });
      const disabled = metrics.getByRole('button', { name: 'About Disabled' });
      const tips = page.getByRole('tooltip');
      await expect(metrics.locator('[data-kind=total] dd')).toHaveText(/\d/, { timeout: 15_000 });
      await expect(tips).toHaveCount(0);
      await expect(active).not.toBeFocused();

      const geometry = await metrics.evaluate((element) => ({
        viewport: innerWidth,
        documentWidth: document.documentElement.scrollWidth,
        tiles: [...element.querySelectorAll('.users-metric')].map((tile) => {
          const { left, top, right, bottom } = tile.getBoundingClientRect();
          const trigger = tile.querySelector('.users-metric-info');
          const b = trigger?.getBoundingClientRect();
          const hit = trigger && getComputedStyle(trigger, '::before');
          const label = tile.querySelector('.users-metric-label > span')?.getBoundingClientRect();
          const glyph = tile.querySelector('svg')?.getBoundingClientRect();
          const value = tile.querySelector('dd')?.getBoundingClientRect();
          return {
            tile: { left, top, right, bottom },
            target: b?.toJSON(), hit: hit && { position: hit.position, inset: hit.inset }, label: label?.toJSON(), glyph: glyph?.toJSON(), value: value?.toJSON(),
            edgeHits: trigger && document.elementFromPoint(left + 8, top + 8) === trigger
              && document.elementFromPoint(right - 8, bottom - 8) === trigger,
          };
        }),
      }));
      await info.attach('geometry', { body: JSON.stringify(geometry, null, 2), contentType: 'application/json' });
      await page.screenshot({ path: info.outputPath('metrics-idle.png') });

      expect(geometry.documentWidth).toBe(geometry.viewport);
      for (const { tile, target, hit, label, glyph, value, edgeHits } of geometry.tiles.slice(1)) {
        expect(edgeHits).toBe(true);
        expect(tile.right - tile.left).toBeGreaterThanOrEqual(44);
        expect(tile.bottom - tile.top).toBeGreaterThanOrEqual(44);
        expect(hit).toEqual({ position: 'absolute', inset: '0px' });
        expect(target.left).toBeCloseTo(glyph.left, 0);
        expect(target.top).toBeCloseTo(glyph.top, 0);
        expect(target.left).toBeGreaterThanOrEqual(tile.left);
        expect(target.right).toBeLessThanOrEqual(tile.right);
        expect(target.top).toBeGreaterThanOrEqual(tile.top);
        expect(target.bottom).toBeLessThanOrEqual(tile.bottom);
        expect(glyph.height).toBeGreaterThanOrEqual(14);
        expect(glyph.height).toBeLessThanOrEqual(16);
        expect(glyph.left).toBeGreaterThanOrEqual(label.right);
        expect(Math.abs(glyph.top + glyph.height / 2 - label.top - label.height / 2)).toBeLessThanOrEqual(1);
        expect(glyph.bottom).toBeLessThanOrEqual(value.top);
      }

      const assertAnchor = async () => {
        const proof = await page.locator('[data-slot=tooltip-content]').evaluate((panel) => {
          const glyph = document.querySelector('.users-metric[data-kind=active] .users-metric-info-icon')!.getBoundingClientRect();
          const arrow = panel.querySelector('svg')!.getBoundingClientRect();
          const box = panel.getBoundingClientRect();
          const sample = document.createElement('div');
          sample.style.backgroundColor = 'var(--panel)';
          document.body.append(sample);
          const isPanelColor = getComputedStyle(panel).backgroundColor === getComputedStyle(sample).backgroundColor;
          sample.remove();
          return { delta: Math.abs((glyph.left + glyph.right - arrow.left - arrow.right) / 2),
            top: box.top, left: box.left, right: box.right, viewport: innerWidth, isPanelColor };
        });
        expect(proof.delta).toBeLessThanOrEqual(2);
        expect(proof.top).toBeGreaterThanOrEqual(7);
        expect(proof.left).toBeGreaterThanOrEqual(7);
        expect(proof.right).toBeLessThanOrEqual(proof.viewport - 7);
        expect(proof.isPanelColor).toBe(true);
      };
      if (touch) {
        // Deliberately tap near the edge, not on the glyph.
        const { tile } = geometry.tiles[1]!;
        await page.touchscreen.tap(tile.left + 8, tile.top + 8);
        await expect(tips).toContainText('This is not online presence.');
        await assertAnchor();
        await page.screenshot({ path: info.outputPath('metrics-open.png') });
        await page.touchscreen.tap(tile.left + 8, tile.top + 8);
        await expect(tips).toHaveCount(0);
        await active.tap();
        await disabled.tap();
        await expect(tips).toHaveCount(1);
        await expect(tips).toContainText('Sign-in is blocked');
        await page.locator('main h1').tap();
        await expect(tips).toHaveCount(0);
      } else {
        await active.hover();
        await expect(tips).toContainText('This is not online presence.');
        await assertAnchor();
        await page.screenshot({ path: info.outputPath('metrics-open.png') });
        await disabled.hover();
        await expect(tips).toContainText('Sign-in is blocked');
        const disabledTile = geometry.tiles[2];
        if (!disabledTile) throw new Error("Expected the Disabled metric tile");
        const { tile } = disabledTile;
        // Move away from both trigger and hoverable tooltip, not through the tooltip corridor.
        await page.mouse.move((tile.left + tile.right) / 2, tile.bottom + 48, { steps: 8 });
        await expect(tips).toHaveCount(0);
      }
      await active.focus();
      await expect(tips).toContainText('This is not online presence.');
      await page.keyboard.press('Escape');
      await expect(tips).toHaveCount(0);
      await expect(active).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(tips).toContainText('This is not online presence.');
      await page.keyboard.press('Tab');
      await expect(disabled).toBeFocused();
    });
  });
}
