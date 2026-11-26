import { expect, test } from '@playwright/test';
import { MAP_CONFIG } from '../config/map-config';
import {
  AISStreamError,
  AISSTREAM_SOCKET_URL,
  AISSTREAM_TIMEOUT_MS,
  createSnapshotErrorResponse,
  createSnapshotSuccessResponse,
  readFirstAISMessage,
} from '../lib/aisstream/snapshot-reader';

class MockWebSocket {
  sentMessages: string[] = [];
  closeCalls = 0;
  private listeners = new Map<string, Set<EventListener>>();

  addEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject,
  ): void {
    const callback: EventListener =
      typeof listener === 'function'
        ? listener
        : (event) => listener.handleEvent(event);
    const listeners = this.listeners.get(type) ?? new Set<EventListener>();
    listeners.add(callback);
    this.listeners.set(type, listeners);
  }

  removeEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject,
  ): void {
    const callback: EventListener =
      typeof listener === 'function'
        ? listener
        : (event) => listener.handleEvent(event);
    this.listeners.get(type)?.delete(callback);
  }

  send(message: string): void {
    this.sentMessages.push(message);
  }

  close(): void {
    this.closeCalls += 1;
  }

  emit(type: string, event: Event): void {
    this.listeners.get(type)?.forEach((listener) => listener(event));
  }

  open(): void {
    this.emit('open', new Event('open'));
  }

  message(data: string): void {
    this.emit('message', new MessageEvent('message', { data }));
  }

  fail(): void {
    this.emit('error', new Event('error'));
  }
}

const fakeSocket = (socket: MockWebSocket) => socket as unknown as WebSocket;

test('При открытии сокета отправляет подписку и возвращает первое сообщение', async () => {
  const socket = new MockWebSocket();
  const resultPromise = readFirstAISMessage('test-key', {
    createWebSocket: (url) => {
      expect(url).toBe(AISSTREAM_SOCKET_URL);
      return fakeSocket(socket);
    },
    timeoutMs: 1_000,
    now: () => new Date('2026-01-02T03:04:05.000Z'),
  });

  socket.open();
  expect(JSON.parse(socket.sentMessages[0])).toEqual({
    APIKey: 'test-key',
    BoundingBoxes: [MAP_CONFIG.regionBounds],
    FilterMessageTypes: ['PositionReport'],
  });

  const raw = {
    MetaData: { MMSI: 123456789 },
    Message: { PositionReport: { Latitude: 51.01, Longitude: 1.51 } },
  };
  socket.message(JSON.stringify(raw));

  await expect(resultPromise).resolves.toEqual({
    raw,
    collectedAt: '2026-01-02T03:04:05.000Z',
  });
  expect(socket.closeCalls).toBe(1);
});

test('После 15 секунд без сообщения возвращает успешный пустой ответ', async () => {
  expect(AISSTREAM_TIMEOUT_MS).toBe(15_000);

  const socket = new MockWebSocket();
  const resultPromise = readFirstAISMessage('test-key', {
    createWebSocket: () => fakeSocket(socket),
    timeoutMs: 10,
    now: () => new Date('2026-01-02T03:04:05.000Z'),
  });
  socket.open();

  const result = await resultPromise;
  const response = createSnapshotSuccessResponse(result);
  expect(response.status).toBe(200);
  await expect(response.json()).resolves.toEqual({
    ok: true,
    raw: null,
    collectedAt: '2026-01-02T03:04:05.000Z',
  });
  expect(socket.closeCalls).toBe(1);
});

test('Если за срок не удалось подключиться, возвращает HTTP 502', async () => {
  const socket = new MockWebSocket();
  const resultPromise = readFirstAISMessage('test-key', {
    createWebSocket: () => fakeSocket(socket),
    timeoutMs: 10,
  });

  let error: unknown;
  try {
    await resultPromise;
  } catch (caught) {
    error = caught;
  }

  expect(error).toBeInstanceOf(AISStreamError);
  const response = createSnapshotErrorResponse(
    error,
    '2026-01-02T03:00:00.000Z',
  );
  expect(response.status).toBe(502);
  await expect(response.json()).resolves.toEqual({
    ok: false,
    attemptedAt: '2026-01-02T03:00:00.000Z',
    error: {
      code: 'connect_failed',
      message: 'Не удалось подключиться к источнику',
    },
  });
  expect(socket.closeCalls).toBe(1);
});

test('При ошибке WebSocket возвращает фиксированную ошибку подключения', async () => {
  const socket = new MockWebSocket();
  const resultPromise = readFirstAISMessage('test-key', {
    createWebSocket: () => fakeSocket(socket),
    timeoutMs: 1_000,
  });
  socket.fail();

  let error: unknown;
  try {
    await resultPromise;
  } catch (caught) {
    error = caught;
  }

  const response = createSnapshotErrorResponse(
    error,
    '2026-01-02T03:00:00.000Z',
  );
  expect(response.status).toBe(502);
  await expect(response.json()).resolves.toMatchObject({
    ok: false,
    error: {
      code: 'connect_failed',
      message: 'Не удалось подключиться к источнику',
    },
  });
  expect(socket.closeCalls).toBe(1);
});
