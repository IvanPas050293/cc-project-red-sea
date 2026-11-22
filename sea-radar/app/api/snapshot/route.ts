import { getAISStreamApiKey } from "../../../config/aisstream-key";
import {
  AISStreamError,
  createSnapshotErrorResponse,
  readFirstAISMessage,
} from "../../../lib/aisstream/snapshot-reader";

export const runtime = "nodejs";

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
    const result = await readFirstAISMessage(apiKey, {
      signal: request.signal,
    });

    return Response.json({
      ok: true,
      raw: result.raw,
      collectedAt: result.collectedAt,
    });
  } catch (error) {
    return createSnapshotErrorResponse(error, attemptedAt);
  }
}
