import { expect, test } from '@playwright/test';
import {
  AIS_SNAPSHOT_MAX_VESSELS,
  AIS_SNAPSHOT_WINDOW_SECONDS,
  collectSnapshot,
  type SnapshotClock,
  type SnapshotEventSource,
  type SnapshotSourceEvent,
} from '../lib/aisstream/snapshot-collector';

class FakeClock implements SnapshotClock {
  nowValue = '2026-11-26T18:52:24.000Z';
  nextHandle = 0;
  clearedHandles: unknown[] = [];
  scheduledDelays: number[] = [];
  private timers = new Map<number, () => void>();

  now(): string {
    return this.nowValue;
  }

  setTimeout(callback: () => void, delayMs: number): unknown {
    const handle = ++this.nextHandle;
    this.timers.set(handle, callback);
    this.scheduledDelays.push(delayMs);
    return handle;
  }

  clearTimeout(handle: unknown): void {
    this.clearedHandles.push(handle);
    this.timers.delete(handle as number);
  }

  elapseWindow(): void {
    this.nowValue = '2026-11-26T18:52:39.000Z';
    const callbacks = [...this.timers.values()];
    this.timers.clear();
    callbacks.forEach((callback) => callback());
  }

  get pendingTimerCount(): number {
    return this.timers.size;
  }
}

class FakeSource implements SnapshotEventSource {
  closeCalls = 0;
  private listeners = new Set<(event: SnapshotSourceEvent) => void>();

  constructor(private readonly sendsSubscription = true) {}

  subscribe(listener: (event: SnapshotSourceEvent) => void): () => void {
    this.listeners.add(listener);
    if (this.sendsSubscription) listener({ type: 'subscribed' });
    return () => this.listeners.delete(listener);
  }

  close(): void {
    this.closeCalls += 1;
  }

  emit(event: SnapshotSourceEvent): void {
    this.listeners.forEach((listener) => listener(event));
  }
}

function positionReport(
  id: string,
  timestamp: string,
  lat = 51.01,
  lon = 1.51,
) {
  return {
    MessageType: 'PositionReport',
    MetaData: {
      MMSI: id,
      ShipName: `Vessel ${id}`,
      time_utc: timestamp,
    },
    Message: {
      PositionReport: {
        Latitude: lat,
        Longitude: lon,
        Sog: 7.5,
        Cog: 80,
      },
    },
  };
}

test('Оставляет самую свежую позицию, а при равном времени — первую', async () => {
  const source = new FakeSource();
  const clock = new FakeClock();
  const resultPromise = collectSnapshot(source, clock);

  source.emit({
    type: 'message',
    raw: positionReport('vessel-1', '2026-11-26T18:52:20.001Z', 51.001),
  });
  source.emit({
    type: 'message',
    raw: positionReport('vessel-1', '2026-11-26T18:52:20.003Z', 51.003),
  });
  source.emit({
    type: 'message',
    raw: positionReport('vessel-1', '2026-11-26T18:52:20.002Z', 51.002),
  });
  source.emit({
    type: 'message',
    raw: positionReport('vessel-1', '2026-11-26T18:52:20.003Z', 51.004),
  });
  clock.elapseWindow();

  await expect(resultPromise).resolves.toEqual({
    ok: true,
    vessels: [
      {
        id: 'vessel-1',
        name: 'Vessel vessel-1',
        lat: 51.003,
        lon: 1.51,
        speedKnots: 7.5,
        courseDeg: 80,
        timestamp: '2026-11-26T18:52:20.003Z',
        source: 'aisstream',
      },
    ],
    collectedAt: '2026-11-26T18:52:39.000Z',
    windowSeconds: 15,
    count: 1,
    truncated: false,
    reason: 'window_elapsed',
  });
  expect(clock.scheduledDelays).toEqual([15_000]);
  expect(clock.pendingTimerCount).toBe(0);
  expect(source.closeCalls).toBe(1);
});

test('Более новое сообщение заменяет весь объект и очищает название до null', async () => {
  const source = new FakeSource();
  const clock = new FakeClock();
  const resultPromise = collectSnapshot(source, clock);

  source.emit({
    type: 'message',
    raw: positionReport('vessel-1', '2026-11-26T18:52:20.000Z', 51.01),
  });
  source.emit({
    type: 'message',
    raw: {
      ...positionReport('vessel-1', '2026-11-26T18:52:21.000Z', 51.02),
      MetaData: {
        MMSI: 'vessel-1',
        ShipName: '   ',
        time_utc: '2026-11-26T18:52:21.000Z',
      },
    },
  });
  clock.elapseWindow();

  const result = await resultPromise;
  expect(result.vessels).toEqual([
    {
      id: 'vessel-1',
      name: null,
      lat: 51.02,
      lon: 1.51,
      speedKnots: 7.5,
      courseDeg: 80,
      timestamp: '2026-11-26T18:52:21.000Z',
      source: 'aisstream',
    },
  ]);
});

test('Дубликаты не увеличивают count, а достижение 100 судов завершает сбор', async () => {
  const source = new FakeSource();
  const clock = new FakeClock();
  const resultPromise = collectSnapshot(source, clock);

  source.emit({
    type: 'message',
    raw: positionReport('vessel-1', '2026-11-26T18:52:20.000Z'),
  });
  source.emit({
    type: 'message',
    raw: positionReport('vessel-1', '2026-11-26T18:52:21.000Z'),
  });

  for (let index = 2; index <= AIS_SNAPSHOT_MAX_VESSELS; index += 1) {
    source.emit({
      type: 'message',
      raw: positionReport(`vessel-${index}`, '2026-11-26T18:52:22.000Z'),
    });
  }

  const result = await resultPromise;
  expect(result).toMatchObject({
    ok: true,
    count: 100,
    truncated: true,
    reason: 'limit_reached',
    windowSeconds: AIS_SNAPSHOT_WINDOW_SECONDS,
  });
  expect(result.vessels).toHaveLength(100);
  expect(result.vessels[0].timestamp).toBe('2026-11-26T18:52:21.000Z');
  expect(source.closeCalls).toBe(1);
  expect(clock.pendingTimerCount).toBe(0);

  source.emit({
    type: 'message',
    raw: positionReport('late-vessel', '2026-11-26T18:52:23.000Z'),
  });
  expect(result.vessels).toHaveLength(100);
});

test('Сто повторов одного судна не завершают сбор раньше окна', async () => {
  const source = new FakeSource();
  const clock = new FakeClock();
  const resultPromise = collectSnapshot(source, clock);

  for (let index = 0; index < 100; index += 1) {
    source.emit({
      type: 'message',
      raw: positionReport('vessel-1', '2026-11-26T18:52:20.000Z'),
    });
  }

  expect(source.closeCalls).toBe(0);
  expect(clock.pendingTimerCount).toBe(1);
  clock.elapseWindow();

  await expect(resultPromise).resolves.toMatchObject({
    ok: true,
    count: 1,
    truncated: false,
    reason: 'window_elapsed',
    collectedAt: '2026-11-26T18:52:39.000Z',
  });
  expect(source.closeCalls).toBe(1);
  expect(clock.pendingTimerCount).toBe(0);
});

test('Истечение окна до отправки подписки считается connect_failed', async () => {
  const source = new FakeSource(false);
  const clock = new FakeClock();
  const resultPromise = collectSnapshot(source, clock);

  clock.elapseWindow();

  await expect(resultPromise).rejects.toMatchObject({ code: 'connect_failed' });
  expect(source.closeCalls).toBe(1);
  expect(clock.pendingTimerCount).toBe(0);
});

test('Игнорирует невалидные отчёты и завершает пустое окно успешно', async () => {
  const source = new FakeSource();
  const clock = new FakeClock();
  const resultPromise = collectSnapshot(source, clock);

  source.emit({ type: 'message', raw: { MessageType: 'SubscriptionConfirmation' } });
  source.emit({
    type: 'message',
    raw: positionReport('invalid-position', '2026-11-26T18:52:20.000Z', 91),
  });
  clock.elapseWindow();

  const result = await resultPromise;
  expect(result).toMatchObject({
    ok: true,
    vessels: [],
    collectedAt: '2026-11-26T18:52:39.000Z',
    windowSeconds: 15,
    count: 0,
    truncated: false,
    reason: 'window_elapsed',
  });
  expect(Object.keys(result).sort()).toEqual([
    'collectedAt',
    'count',
    'ok',
    'reason',
    'truncated',
    'vessels',
    'windowSeconds',
  ]);
  expect(source.closeCalls).toBe(1);
});

test('Сбой подключения отклоняет сбор', async () => {
  const source = new FakeSource();
  const clock = new FakeClock();
  const resultPromise = collectSnapshot(source, clock);

  source.emit({ type: 'error', code: 'connect_failed' });

  await expect(resultPromise).rejects.toMatchObject({ code: 'connect_failed' });
  expect(source.closeCalls).toBe(1);
  expect(clock.pendingTimerCount).toBe(0);
});

test('Ошибка источника после трёх сообщений отклоняет сбор без частичного результата', async () => {
  const source = new FakeSource();
  const clock = new FakeClock();
  const resultPromise = collectSnapshot(source, clock);

  for (let index = 1; index <= 3; index += 1) {
    source.emit({
      type: 'message',
      raw: positionReport(`vessel-${index}`, '2026-11-26T18:52:20.000Z'),
    });
  }
  source.emit({ type: 'error', code: 'provider_error' });

  await expect(resultPromise).rejects.toMatchObject({ code: 'provider_error' });
  expect(source.closeCalls).toBe(1);
  expect(clock.pendingTimerCount).toBe(0);
});

test('Ошибка после завершения по лимиту не меняет успешный результат', async () => {
  const source = new FakeSource();
  const clock = new FakeClock();
  const resultPromise = collectSnapshot(source, clock);

  for (let index = 1; index <= 100; index += 1) {
    source.emit({
      type: 'message',
      raw: positionReport(`vessel-${index}`, '2026-11-26T18:52:20.000Z'),
    });
  }

  const result = await resultPromise;
  source.emit({ type: 'error', code: 'provider_error' });
  expect(result).toMatchObject({
    count: 100,
    truncated: true,
    reason: 'limit_reached',
  });
  expect(source.closeCalls).toBe(1);
  expect(clock.pendingTimerCount).toBe(0);
});

test('Обрыв соединения и отмена отклоняют сбор и очищают ресурсы', async () => {
  const disconnectSource = new FakeSource();
  const disconnectClock = new FakeClock();
  const disconnectPromise = collectSnapshot(disconnectSource, disconnectClock);
  for (let index = 1; index <= 3; index += 1) {
    disconnectSource.emit({
      type: 'message',
      raw: positionReport(`vessel-${index}`, '2026-11-26T18:52:20.000Z'),
    });
  }
  disconnectSource.emit({ type: 'close' });
  await expect(disconnectPromise).rejects.toMatchObject({ code: 'disconnected' });
  expect(disconnectSource.closeCalls).toBe(1);
  expect(disconnectClock.pendingTimerCount).toBe(0);

  const cancelSource = new FakeSource();
  const cancelClock = new FakeClock();
  const controller = new AbortController();
  const cancelPromise = collectSnapshot(cancelSource, cancelClock, controller.signal);
  controller.abort();
  await expect(cancelPromise).rejects.toMatchObject({ code: 'cancelled' });
  expect(cancelSource.closeCalls).toBe(1);
  expect(cancelClock.pendingTimerCount).toBe(0);
});
