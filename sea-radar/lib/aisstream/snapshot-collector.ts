import type { Vessel } from "../../config/vessels";
import { positionReportToVessel } from "./position-report";

export const AIS_SNAPSHOT_WINDOW_SECONDS = 15;
export const AIS_SNAPSHOT_MAX_VESSELS = 100;

export type SnapshotStopReason = "window_elapsed" | "limit_reached";

export type SnapshotCollectionResult = {
  ok: true;
  vessels: Vessel[];
  collectedAt: string;
  windowSeconds: typeof AIS_SNAPSHOT_WINDOW_SECONDS;
  count: number;
  truncated: boolean;
  reason: SnapshotStopReason;
};

export type SnapshotSourceFailure =
  | "connect_failed"
  | "provider_error"
  | "disconnected";

export type SnapshotSourceEvent =
  | { type: "subscribed" }
  | { type: "message"; raw: unknown }
  | { type: "error"; code: SnapshotSourceFailure }
  | { type: "close" };

export interface SnapshotEventSource {
  subscribe(listener: (event: SnapshotSourceEvent) => void): () => void;
  close(): void;
}

export interface SnapshotClock {
  now(): string;
  setTimeout(callback: () => void, delayMs: number): unknown;
  clearTimeout(handle: unknown): void;
}

export type SnapshotCollectionErrorCode = SnapshotSourceFailure | "cancelled";

export class SnapshotCollectionError extends Error {
  constructor(readonly code: SnapshotCollectionErrorCode) {
    super(code);
    this.name = "SnapshotCollectionError";
  }
}

export function collectSnapshot(
  source: SnapshotEventSource,
  clock: SnapshotClock,
  signal?: AbortSignal,
): Promise<SnapshotCollectionResult> {
  return new Promise((resolve, reject) => {
    const vesselsById = new Map<string, Vessel>();
    let settled = false;
    let timerHandle: unknown;
    let timerStarted = false;
    let subscriptionSent = false;
    let unsubscribe = () => {};

    const cleanup = () => {
      try {
        if (timerStarted) clock.clearTimeout(timerHandle);
      } catch {
        // Cleanup must not replace the collection result.
      }
      signal?.removeEventListener("abort", onAbort);
      try {
        unsubscribe();
      } catch {
        // Cleanup must not replace the collection result.
      }
      try {
        source.close();
      } catch {
        // Cleanup must not replace the collection result.
      }
    };

    const fail = (code: SnapshotCollectionErrorCode) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new SnapshotCollectionError(code));
    };

    const finish = (reason: SnapshotStopReason, truncated: boolean) => {
      if (settled) return;
      settled = true;
      const vessels = Array.from(vesselsById.values());
      const result: SnapshotCollectionResult = {
        ok: true,
        vessels,
        collectedAt: clock.now(),
        windowSeconds: AIS_SNAPSHOT_WINDOW_SECONDS,
        count: vessels.length,
        truncated,
        reason,
      };
      cleanup();
      resolve(result);
    };

    const onAbort = () => fail("cancelled");

    const onEvent = (event: SnapshotSourceEvent) => {
      if (settled) return;

      if (event.type === "subscribed") {
        subscriptionSent = true;
        return;
      }
      if (event.type === "error") {
        fail(event.code);
        return;
      }
      if (event.type === "close") {
        fail("disconnected");
        return;
      }

      const vessel = positionReportToVessel(event.raw);
      if (!vessel) return;

      const current = vesselsById.get(vessel.id);
      if (!current || vessel.timestamp > current.timestamp) {
        vesselsById.set(vessel.id, vessel);
      }

      if (vesselsById.size >= AIS_SNAPSHOT_MAX_VESSELS) {
        finish("limit_reached", true);
      }
    };

    if (signal?.aborted) {
      fail("cancelled");
      return;
    }
    signal?.addEventListener("abort", onAbort, { once: true });

    try {
      timerHandle = clock.setTimeout(() => {
        if (subscriptionSent) {
          finish("window_elapsed", false);
        } else {
          fail("connect_failed");
        }
      }, AIS_SNAPSHOT_WINDOW_SECONDS * 1000);
      timerStarted = true;
      if (settled) return;

      const removeListener = source.subscribe(onEvent);
      if (settled) {
        removeListener();
      } else {
        unsubscribe = removeListener;
      }
    } catch {
      fail("connect_failed");
    }
  });
}
