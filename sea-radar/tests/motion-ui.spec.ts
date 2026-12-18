import { expect, test, type Page } from '@playwright/test';

const initialTime = new Date('2026-01-01T00:00:00.000Z');

async function openDemoMap(page: Page) {
  await page.clock.install({ time: initialTime });
  await page.route('https://tile.openstreetmap.org/**', (route) => route.abort());
  await page.goto('/');
}

test('После одного тика демонстрационное судно и карточка показывают новую позицию', async ({ page }) => {
  await openDemoMap(page);
  const marker = page.locator('[data-vessel-id="demo-1"]');
  await expect(marker).toHaveCount(1);
  await marker.click();
  const card = page.getByRole('region', { name: 'Карточка судна' });

  await expect(card.getByText('51.01500, 1.43000')).toBeVisible();
  await page.clock.runFor(2_000);
  await expect(card.getByText('51.01800, 1.45000')).toBeVisible();
  await expect(marker).toHaveAttribute('data-vessel-id', 'demo-1');
});

test('В конце маршрута судно сохраняет позицию, курс, время и нулевую скорость', async ({ page }) => {
  await openDemoMap(page);
  const marker = page.locator('[data-vessel-id="demo-1"]');
  await expect(marker).toHaveCount(1);
  await marker.click();
  const card = page.getByRole('region', { name: 'Карточка судна' });

  await page.clock.runFor(18_000);
  await expect(card.getByText('51.04200, 1.61000')).toBeVisible();
  await expect(card.getByText('0 уз', { exact: true })).toBeVisible();
  await expect(card.getByText('77°', { exact: true })).toBeVisible();
  await expect(card.getByText('00:00:18 UTC')).toBeVisible();

  await page.clock.runFor(10_000);
  await expect(card.getByText('51.04200, 1.61000')).toBeVisible();
  await expect(card.getByText('0 уз', { exact: true })).toBeVisible();
  await expect(card.getByText('77°', { exact: true })).toBeVisible();
  await expect(card.getByText('00:00:18 UTC')).toBeVisible();
});
