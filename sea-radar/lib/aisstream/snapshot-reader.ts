import { MAP_CONFIG } from "../../config/map-config";
import {
  SnapshotCollectionError,
  type SnapshotCollectionResult,
  type SnapshotEventSource,
  type SnapshotSourceEvent,
} from "./snapshot-collector";

export const AISSTREAM_SOCKET_URL = "wss://stream.aisstream.io/v0/stream";

export type AISStreamErrorCode =
  | "no_api_key"
  | "connect_failed"
  | "provider_error"
  | "disconnected"
  | "internal";

const ERROR_MESSAGES: Record<AISStreamErrorCode, string> = {
  no_api_key: "Ключ AISStream не настроен",
  connect_failed: "Не удалось подключиться к источнику",
  provider_error: "Источник вернул ошибку",
  disconnected: "Соединение с источником разорвано",
  internal: "Внутренняя ошибка сервера",
};

export class AISStreamError extends Error {
  constructor(readonly code: AISStreamErrorCode) {
    super(ERROR_MESSAGES[code]);
    this.name = "AISStreamError";
  }
}

export type AISStreamEventSourceOptions = {
  createWebSocket?: (url: string) => WebSocket;
};

async function parseMessage(data: unknown): Promise<unknown> {
  if (typeof data === "string") return JSON.parse(data);

  if (data instanceof ArrayBuffer) {
    return JSON.parse(new TextDecoder().decode(data));
  }

  if (ArrayBuffer.isView(data)) {
    return JSON.parse(
      new TextDecoder().decode(
        new Uint8Array(data.buffer, data.byteOffset, data.byteLength),
      ),
    );
  }

  if (typeof Blob !== "undefined" && data instanceof Blob) {
    return JSON.parse(await data.text());
  }

  if (data !== null && typeof data === "object") return data;
  throw new Error("Invalid WebSocket message");
}

function isProviderError(raw: unknown): boolean {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return false;
  }

  return "error" in raw || "Error" in raw;
}

export function createAISStreamEventSource(
  apiKey: string,
  options: AISStreamEventSourceOptions = {},
): SnapshotEventSource {
  const createWebSocket =
    options.createWebSocket ?? ((url: string) => new WebSocket(url));
  const listeners = new Set<(event: SnapshotSourceEvent) => void>();
  let socket: WebSocket | undefined;
  let closed = false;
  let subscribed = false;

  const emit = (event: SnapshotSourceEvent) => {
    if (closed) return;
    listeners.forEach((listener) => listener(event));
  };

  const onOpen = () => {
    if (closed || !socket) return;

    try {
      socket.send(
        JSON.stringify({
          APIKey: apiKey,
          BoundingBoxes: [MAP_CONFIG.regionBounds],
          FilterMessageTypes: ["PositionReport"],
        }),
      );
      subscribed = true;
      emit({ type: "subscribed" });
    } catch {
      emit({ type: "error", code: "connect_failed" });
    }
  };

  const onMessage = (event: MessageEvent) => {
    if (closed) return;

    void parseMessage(event.data)
      .then((raw) => {
        if (closed) return;
        if (isProviderError(raw)) {
          emit({ type: "error", code: "provider_error" });
          return;
        }
        emit({ type: "message", raw });
      })
      .catch(() => emit({ type: "error", code: "provider_error" }));
  };

  const onError = () => {
    emit({
      type: "error",
      code: subscribed ? "provider_error" : "connect_failed",
    });
  };

  const onClose = () => {
    if (subscribed) {
      emit({ type: "close" });
    } else {
      emit({ type: "error", code: "connect_failed" });
    }
  };

  const removeSocketListeners = () => {
    if (!socket) return;
    socket.removeEventListener("open", onOpen);
    socket.removeEventListener("message", onMessage);
    socket.removeEventListener("error", onError);
    socket.removeEventListener("close", onClose);
  };

  return {
    subscribe(listener) {
      if (closed) {
        listener({ type: "error", code: "connect_failed" });
        return () => {};
      }

      listeners.add(listener);
      if (!socket) {
        try {
          socket = createWebSocket(AISSTREAM_SOCKET_URL);
          socket.addEventListener("open", onOpen);
          socket.addEventListener("message", onMessage);
          socket.addEventListener("error", onError);
          socket.addEventListener("close", onClose);
        } catch {
          emit({ type: "error", code: "connect_failed" });
        }
      }

      return () => listeners.delete(listener);
    },
    close() {
      if (closed) return;
      closed = true;
      listeners.clear();
      removeSocketListeners();
      try {
        socket?.close();
      } catch {
        // The socket may already be closing or closed.
      }
    },
  };
}

export function createSnapshotSuccessResponse(
  result: SnapshotCollectionResult,
): Response {
  return Response.json({
    ok: true,
    vessels: result.vessels,
    collectedAt: result.collectedAt,
    windowSeconds: result.windowSeconds,
    count: result.count,
    truncated: result.truncated,
    reason: result.reason,
  });
}

export function createSnapshotErrorResponse(
  error: unknown,
  attemptedAt: string,
): Response {
  let code: AISStreamErrorCode = "internal";
  if (error instanceof AISStreamError) {
    code = error.code;
  } else if (error instanceof SnapshotCollectionError) {
    code = error.code === "cancelled" ? "internal" : error.code;
  }

  return Response.json(
    {
      ok: false,
      attemptedAt,
      error: {
        code,
        message: ERROR_MESSAGES[code],
      },
    },
    { status: 502 },
  );
}
