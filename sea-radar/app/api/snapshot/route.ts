import { getAISStreamApiKey } from "../../../config/aisstream-key";
import {
  AISStreamError,
  createAISStreamEventSource,
  createSnapshotErrorResponse,
  createSnapshotSuccessResponse,
} from "../../../lib/aisstream/snapshot-reader";
import {
  collectSnapshot,
  type SnapshotClock,
} from "../../../lib/aisstream/snapshot-collector";

export const runtime = "nodejs";

const serverClock: SnapshotClock = {
  now: () => new Date().toISOString(),
  setTimeout: (callback, delayMs) => globalThis.setTimeout(callback, delayMs),
  clearTimeout: (handle) =>
    globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export async function GET(request: Request): Promise<Response> {
  const attemptedAt = new Date().toISOString();
  const apiKey = getAISStreamApiKey();

  if (!apiKey) {
    return createSnapshotErrorResponse(
      new AISStreamError("no_api_key"),
      attemptedAt,
    );
  }

  try {
    const source = createAISStreamEventSource(apiKey);
    const result = await collectSnapshot(source, serverClock, request.signal);

    return createSnapshotSuccessResponse(result);
  } catch (error) {
    return createSnapshotErrorResponse(error, attemptedAt);
  }
}
