import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route('https://tile.openstreetmap.org/**', (route) =>
    route.abort(),
  );
  await page.goto('/');
});

test('На карте отображаются три судна', async ({ page }) => {
  await expect(page.locator('[data-vessel-id]')).toHaveCount(3);
});

test('Клик по судну открывает карточку с его идентификатором', async ({ page }) => {
  await page.locator('[data-vessel-id="demo-2"]').click();

  const card = page.getByRole('region', { name: 'Карточка судна' });
  await expect(card).toBeVisible();
  await expect(card.getByRole('heading')).toHaveText('Судно demo-2');
});

test('Повторный клик по выбранному судну не закрывает карточку', async ({ page }) => {
  const vessel = page.locator('[data-vessel-id="demo-1"]');
  await vessel.click();

  const card = page.getByRole('region', { name: 'Карточка судна' });
  await expect(card).toBeVisible();

  await vessel.click();
  await expect(card).toBeVisible();
  await expect(card.getByRole('heading')).toHaveText('Судно demo-1');
});
