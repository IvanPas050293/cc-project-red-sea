import { expect, test } from '@playwright/test';
import { MAP_CONFIG } from '../config/map-config';
import {
  AISSTREAM_SOCKET_URL,
  createAISStreamEventSource,
} from '../lib/aisstream/snapshot-reader';
import type { SnapshotSourceEvent } from '../lib/aisstream/snapshot-collector';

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

  disconnect(): void {
    this.emit('close', new Event('close'));
  }
}

const fakeSocket = (socket: MockWebSocket) => socket as unknown as WebSocket;

test('Открывает сокет и сразу отправляет подписку на район', async () => {
  const socket = new MockWebSocket();
  const source = createAISStreamEventSource('test-key', {
    createWebSocket: (url) => {
      expect(url).toBe(AISSTREAM_SOCKET_URL);
      return fakeSocket(socket);
    },
  });
  const events: SnapshotSourceEvent[] = [];
  source.subscribe((event) => events.push(event));

  socket.open();
  expect(JSON.parse(socket.sentMessages[0])).toEqual({
    APIKey: 'test-key',
    BoundingBoxes: [MAP_CONFIG.regionBounds],
    FilterMessageTypes: ['PositionReport'],
  });

  const report = {
    MessageType: 'PositionReport',
    MetaData: { MMSI: 123456789 },
    Message: { PositionReport: { Latitude: 51.01, Longitude: 1.51 } },
  };
  socket.message(JSON.stringify(report));
  await Promise.resolve();

  expect(events).toEqual([
    { type: 'subscribed' },
    { type: 'message', raw: report },
  ]);
  source.close();
  expect(socket.closeCalls).toBe(1);
});

test('Передаёт ошибки источника, не раскрывая payload', async () => {
  const socket = new MockWebSocket();
  const source = createAISStreamEventSource('test-key', {
    createWebSocket: () => fakeSocket(socket),
  });
  const events: SnapshotSourceEvent[] = [];
  source.subscribe((event) => events.push(event));

  socket.message(JSON.stringify({ error: 'private provider details' }));
  await Promise.resolve();

  expect(events).toEqual([{ type: 'error', code: 'provider_error' }]);
  source.close();
  expect(socket.closeCalls).toBe(1);
});

test('Передаёт сбой подключения и закрытие активного соединения', () => {
  const connectingSocket = new MockWebSocket();
  const connectingSource = createAISStreamEventSource('test-key', {
    createWebSocket: () => fakeSocket(connectingSocket),
  });
  const connectionEvents: SnapshotSourceEvent[] = [];
  connectingSource.subscribe((event) => connectionEvents.push(event));
  connectingSocket.fail();
  expect(connectionEvents).toEqual([
    { type: 'error', code: 'connect_failed' },
  ]);
  connectingSource.close();

  const activeSocket = new MockWebSocket();
  const activeSource = createAISStreamEventSource('test-key', {
    createWebSocket: () => fakeSocket(activeSocket),
  });
  const activeEvents: SnapshotSourceEvent[] = [];
  activeSource.subscribe((event) => activeEvents.push(event));
  activeSocket.open();
  activeSocket.disconnect();
  expect(activeEvents).toEqual([
    { type: 'subscribed' },
    { type: 'close' },
  ]);
  activeSource.close();
  expect(activeSocket.closeCalls).toBe(1);
});
