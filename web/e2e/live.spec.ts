import { expect, test } from '@playwright/test';

/** Vrais appels à Lichess : LIVE=1 npm run e2e */
test.skip(!process.env.LIVE, 'réseau réel : LIVE=1 pour lancer');

test('Lichess : défi du jour et exercice par thème', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('/');
  await expect(page.locator('.hr', { hasText: 'Défi du jour' })).toBeVisible({ timeout: 15_000 });
  await page.locator('#tabbar [data-view="train"]').click();
  await page.locator('.th', { hasText: 'Clouage' }).click();
  await expect(page.locator('.drill-title')).toContainText('Thème · Clouage', { timeout: 15_000 });
  expect(errors).toEqual([]);
});
