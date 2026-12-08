import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { history, open, setup } from './helpers';

test('accueil : vignettes, coachs, pas d’erreur', async ({ page }) => {
  const errors = await setup(page);
  await open(page);
  await expect(page.locator('.h-tiles .ht')).toHaveCount(4);
  await expect(page.locator('.rings .ring')).toHaveCount(4);
  await expect(page.locator('.ht', { hasText: 'Ma progression' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('Ma progression : chiffres, courbe, ouvertures, historique', async ({ page }) => {
  const errors = await setup(page);
  await open(page, { recent: history(6) });
  await page.locator('.ht', { hasText: 'Ma progression' }).click();
  await expect(page.locator('#screen-title')).toHaveText('Ma progression');
  await expect(page.locator('.pg-tile').first()).toContainText('6');
  await expect(page.locator('.pg-chart .pg-pt')).toHaveCount(6);
  await page.locator('.pg-pt').last().click();
  await expect(page.locator('#pg-tip')).toContainText('75,0 %');
  await expect(page.locator('.pg-table tbody tr')).toHaveCount(2);
  await expect(page.locator('.pg-table')).toContainText('Partie italienne');
  await expect(page.locator('.li[data-action="recent-open"]')).toHaveCount(6);
  expect(errors).toEqual([]);
});

test('exercice par thème : solution puis exercice suivant', async ({ page }) => {
  const errors = await setup(page);
  await open(page);
  await page.locator('.ht', { hasText: 'Thèmes' }).click();
  await page.locator('.th', { hasText: 'Fourchette' }).click();
  await expect(page.locator('.drill-title')).toContainText('Thème · Fourchette');
  await page.getByRole('button', { name: 'Solution' }).click();
  await expect(page.locator('.drill-status')).toHaveText('Solution', { timeout: 10_000 });
  await page.getByRole('button', { name: 'Exercice suivant' }).click();
  await expect(page.locator('.drill-title')).toContainText('0/1 réussis');
  expect(errors).toEqual([]);
});

test('Analyse : menu Outils → Placer les pièces → retour', async ({ page }) => {
  const errors = await setup(page);
  await open(page);
  await page.locator('#tabbar [data-view="analysis"]').click();
  // Accès direct au-dessus de l'échiquier…
  await page.locator('#mode-bar .mode-go', { hasText: 'Placer les pièces' }).click();
  await expect(page.locator('#mode-label')).toHaveText('Placer les pièces');
  await page.getByRole('button', { name: 'Revenir à l’analyse' }).click();
  await expect(page.locator('#mode-label')).toBeHidden();
  // … et par le menu Outils.
  await page.getByRole('button', { name: 'Plus d’outils' }).click();
  await page.locator('#io-dialog .hr', { hasText: 'Placer les pièces' }).click();
  await expect(page.locator('#mode-label')).toHaveText('Placer les pièces');
  await expect(page.locator('#mode-bar .mode-go').first()).toBeHidden();
  expect(errors).toEqual([]);
});

test('import automatique depuis Lichess', async ({ page }) => {
  const errors = await setup(page);
  await open(page, { settings: { lichessUser: 'moi', autoImport: true } });
  await expect(page.locator('.hr', { hasText: 'nouvelles parties' })).toBeVisible();
  await page.locator('.hr', { hasText: 'nouvelles parties' }).click();
  await expect(page.locator('.li[data-action="recent-open"]')).toHaveCount(2);
  await expect(page.locator('.pg-tile').first()).toContainText('2 V · 0 N · 0 D');
  expect(errors).toEqual([]);
});

test('sauvegarde : export puis import', async ({ page }) => {
  const errors = await setup(page);
  await open(page, { recent: history(3) });
  await page.getByRole('button', { name: 'Réglages' }).click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exporter' }).click()]);
  expect(dl.suggestedFilename()).toMatch(/^chessknova-sauvegarde-\d{4}-\d\d-\d\d\.json$/);
  const file = JSON.parse(readFileSync((await dl.path())!, 'utf8'));
  expect(file.app).toBe('chessknova');
  expect(JSON.parse(file.data.recent)).toHaveLength(3);
  // Tout effacer puis restaurer.
  await page.evaluate(() => localStorage.removeItem('echecs-analyse:recent'));
  await page.locator('#backup-file').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) });
  await page.waitForEvent('load');
  const n = await page.evaluate(() => JSON.parse(localStorage.getItem('echecs-analyse:recent') ?? '[]').length);
  expect(n).toBe(3);
  expect(errors).toEqual([]);
});

test('match contre Charlotte : abandon', async ({ page }) => {
  const errors = await setup(page);
  await open(page);
  await page.locator('.ring', { hasText: 'Charlotte' }).click();
  await expect(page.locator('#screen-title')).toHaveText('Contre Charlotte');
  await page.getByRole('button', { name: 'Abandonner' }).click();
  await expect(page.locator('body')).toContainText(/abandon/i);
  expect(errors).toEqual([]);
});
