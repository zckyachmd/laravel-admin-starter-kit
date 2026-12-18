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
          const label = tile.querySelector('.users-metric-label > span')?.getBoundingClientRect();
          const glyph = tile.querySelector('svg')?.getBoundingClientRect();
          const value = tile.querySelector('dd')?.getBoundingClientRect();
          return {
            tile: { left, top, right, bottom },
            target: b?.toJSON(), label: label?.toJSON(), glyph: glyph?.toJSON(), value: value?.toJSON(),
            edgeHits: trigger && document.elementFromPoint(left + 8, top + 8) === trigger
              && document.elementFromPoint(right - 8, bottom - 8) === trigger,
          };
        }),
      }));
      await info.attach('geometry', { body: JSON.stringify(geometry, null, 2), contentType: 'application/json' });
      await page.screenshot({ path: info.outputPath('metrics-idle.png') });

      expect(geometry.documentWidth).toBe(geometry.viewport);
      for (const { tile, target, label, glyph, value, edgeHits } of geometry.tiles.slice(1)) {
        expect(edgeHits).toBe(true);
        expect(target.width).toBeGreaterThanOrEqual(44);
        expect(target.height).toBeGreaterThanOrEqual(44);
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

      if (touch) {
        // Deliberately tap near the edge, not on the glyph.
        await active.tap({ position: { x: 8, y: 8 } });
        await expect(tips).toContainText('This is not online presence.');
        await page.screenshot({ path: info.outputPath('metrics-open.png') });
        await active.tap({ position: { x: 8, y: 8 } });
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
