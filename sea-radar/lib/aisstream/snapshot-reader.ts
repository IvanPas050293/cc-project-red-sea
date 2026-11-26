import { MAP_CONFIG } from "../../config/map-config";

export const AISSTREAM_SOCKET_URL = "wss://stream.aisstream.io/v0/stream";
export const AISSTREAM_TIMEOUT_MS = 15_000;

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

export type FirstMessageResult = {
  raw: unknown;
  collectedAt: string;
};

export type SnapshotReaderOptions = {
  createWebSocket?: (url: string) => WebSocket;
  timeoutMs?: number;
  now?: () => Date;
  signal?: AbortSignal;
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

export function readFirstAISMessage(
  apiKey: string,
  options: SnapshotReaderOptions = {},
): Promise<FirstMessageResult> {
  const timeoutMs = options.timeoutMs ?? AISSTREAM_TIMEOUT_MS;
  const now = options.now ?? (() => new Date());
  const createWebSocket =
    options.createWebSocket ?? ((url: string) => new WebSocket(url));

  return new Promise((resolve, reject) => {
    let socket: WebSocket | undefined;
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    let opened = false;
    let subscribed = false;
    let settled = false;

    const cleanup = () => {
      if (timeoutId !== undefined) clearTimeout(timeoutId);
      options.signal?.removeEventListener("abort", onAbort);

      if (!socket) return;
      socket.removeEventListener("open", onOpen);
      socket.removeEventListener("message", onMessage);
      socket.removeEventListener("error", onError);
      socket.removeEventListener("close", onClose);
      try {
        socket.close();
      } catch {
        // The socket may already be closing or closed.
      }
    };

    const rejectWith = (code: AISStreamErrorCode) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new AISStreamError(code));
    };

    const resolveWith = (result: FirstMessageResult) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(result);
    };

    const onOpen = () => {
      if (settled || !socket) return;
      opened = true;

      try {
        socket.send(
          JSON.stringify({
            APIKey: apiKey,
            BoundingBoxes: [MAP_CONFIG.regionBounds],
            FilterMessageTypes: ["PositionReport"],
          }),
        );
        subscribed = true;
      } catch {
        rejectWith("connect_failed");
      }
    };

    const onMessage = (event: MessageEvent) => {
      if (settled) return;
      const collectedAt = now().toISOString();

      void parseMessage(event.data)
        .then((raw) => {
          if (settled) return;
          if (isProviderError(raw)) {
            rejectWith("provider_error");
            return;
          }
          resolveWith({ raw, collectedAt });
        })
        .catch(() => rejectWith("provider_error"));
    };

    const onError = () => {
      rejectWith(subscribed ? "provider_error" : "connect_failed");
    };

    const onClose = () => {
      rejectWith(subscribed ? "disconnected" : "connect_failed");
    };

    const onAbort = () => rejectWith("internal");

    timeoutId = setTimeout(() => {
      if (subscribed) {
        resolveWith({ raw: null, collectedAt: now().toISOString() });
      } else {
        rejectWith("connect_failed");
      }
    }, timeoutMs);

    if (options.signal?.aborted) {
      rejectWith("internal");
      return;
    }
    options.signal?.addEventListener("abort", onAbort, { once: true });

    try {
      socket = createWebSocket(AISSTREAM_SOCKET_URL);
      socket.addEventListener("open", onOpen);
      socket.addEventListener("message", onMessage);
      socket.addEventListener("error", onError);
      socket.addEventListener("close", onClose);
    } catch {
      rejectWith("connect_failed");
    }
  });
}

export function createSnapshotSuccessResponse(
  result: FirstMessageResult,
): Response {
  return Response.json({
    ok: true,
    raw: result.raw,
    collectedAt: result.collectedAt,
  });
}

export function createSnapshotErrorResponse(
  error: unknown,
  attemptedAt: string,
): Response {
  const code =
    error instanceof AISStreamError ? error.code : "internal";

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
