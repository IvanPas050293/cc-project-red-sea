import { expect, test } from '@playwright/test';
import type { Vessel } from '../config/vessels';

const collectedAt = '2026-11-26T17:52:06.094Z';

function successPayload(vessels: Vessel[], truncated = false) {
  return {
    ok: true,
    vessels,
    collectedAt,
    windowSeconds: 15,
    count: vessels.length,
    truncated,
    reason: truncated ? 'limit_reached' : 'window_elapsed',
  };
}

const aisVessel: Vessel = {
  id: '235091175',
  name: 'OSPREY BA4',
  lat: 50.857141666666664,
  lon: 0.9891966666666666,
  speedKnots: 6.9,
  courseDeg: 77.2,
  timestamp: '2026-11-26T17:52:09.438Z',
  source: 'aisstream',
};

const aisVesselWithoutMotionData: Vessel = {
  ...aisVessel,
  id: '235091176',
  name: null,
  speedKnots: null,
  courseDeg: null,
};

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date(collectedAt) });
  await page.route('https://tile.openstreetmap.org/**', (route) =>
    route.abort(),
  );
  await page.goto('/');
});

test('Показывает демо и блокирует загрузку пока запрос выполняется', async ({ page }) => {
  let releaseResponse!: () => void;
  const responseGate = new Promise<void>((resolve) => {
    releaseResponse = resolve;
  });

  await page.route('**/api/snapshot', async (route) => {
    await responseGate;
    await route.fulfill({ json: successPayload([]) });
  });

  await expect(page.getByText('Демонстрационные данные')).toBeVisible();
  await expect(page.locator('[data-vessel-id]')).toHaveCount(3);

  const button = page.getByRole('button', { name: 'Загрузить настоящие позиции' });
  await button.click();

  await expect(page.getByText('Загрузка…')).toBeVisible();
  await expect(button).toBeDisabled();
  await expect(page.locator('[data-vessel-id]')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Карточка судна' })).toHaveCount(0);

  releaseResponse();
  await expect(
    page.getByText(
      'AISStream · снимок за 15 с · получен 17:52:06 UTC · судов: 0 · выборка неполная',
    ),
  ).toBeVisible();
  await expect(page.getByText('За время сбора позиции не получены')).toBeVisible();
  await expect(button).toBeEnabled();
});

test('Успешный снимок отображается статично с карточкой и метаданными', async ({ page }) => {
  await page.route('**/api/snapshot', (route) =>
    route.fulfill({ json: successPayload([aisVessel]) }),
  );

  await page.getByRole('button', { name: 'Загрузить настоящие позиции' }).click();
  await expect(
    page.getByText(
      'AISStream · снимок за 15 с · получен 17:52:06 UTC · судов: 1 · выборка неполная',
    ),
  ).toBeVisible();

  const marker = page.locator('[data-vessel-id="235091175"]');
  await expect(marker).toHaveCount(1);
  await marker.click();
  const card = page.getByRole('region', { name: 'Карточка судна' });
  await expect(card.getByRole('heading')).toHaveText('Судно 235091175');
  await expect(card.getByText('50.85714, 0.98920')).toBeVisible();
  await expect(card.getByText('AISStream', { exact: true })).toBeVisible();

  const markerPosition = await marker.getAttribute('style');
  await page.clock.runFor(4_000);
  await expect(marker).toHaveAttribute('style', markerPosition ?? '');
});

test('Для неизвестных скорости и курса использует нейтральный значок и «Нет данных»', async ({ page }) => {
  await page.route('**/api/snapshot', (route) =>
    route.fulfill({ json: successPayload([aisVesselWithoutMotionData]) }),
  );

  await page.getByRole('button', { name: 'Загрузить настоящие позиции' }).click();
  const marker = page.locator('[data-vessel-id="235091176"]');
  await expect(marker).toHaveAttribute('data-icon', 'neutral');
  await marker.click();

  const card = page.getByRole('region', { name: 'Карточка судна' });
  await expect(card.getByText('Нет данных', { exact: true })).toHaveCount(3);
});

test('Показывает суффикс лимита и поддерживает повторную загрузку', async ({ page }) => {
  let requestCount = 0;
  await page.route('**/api/snapshot', async (route) => {
    requestCount += 1;
    await route.fulfill({ json: successPayload([aisVessel], true) });
  });

  const button = page.getByRole('button', { name: 'Загрузить настоящие позиции' });
  await button.click();
  await expect(
    page.getByText(
      'AISStream · снимок за 15 с · получен 17:52:06 UTC · судов: 1 · выборка неполная · остановлено на лимите 100',
    ),
  ).toBeVisible();

  await button.click();
  await expect.poll(() => requestCount).toBe(2);
  await expect(page.locator('[data-vessel-id="235091175"]')).toHaveCount(1);
});

test('При ошибке очищает данные и показывает сообщение с причиной', async ({ page }) => {
  await page.route('**/api/snapshot', (route) =>
    route.fulfill({
      status: 502,
      json: {
        ok: false,
        attemptedAt: collectedAt,
        error: {
          code: 'no_api_key',
          message: 'Ключ AISStream не настроен',
        },
      },
    }),
  );

  const button = page.getByRole('button', { name: 'Загрузить настоящие позиции' });
  await button.click();

  await expect(page.getByText('Данных на карте нет')).toBeVisible();
  await expect(
    page.getByRole('alert').getByText('Не удалось получить данные: Ключ AISStream не настроен'),
  ).toBeVisible();
  await expect(page.locator('[data-vessel-id]')).toHaveCount(0);
  await expect(button).toBeEnabled();
});
