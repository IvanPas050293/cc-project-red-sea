import type { Vessel } from "../../config/vessels";

type UnknownRecord = Record<string, unknown>;

function asRecord(value: unknown): UnknownRecord | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as UnknownRecord)
    : null;
}

function parseTimestamp(value: unknown): string | null {
  if (typeof value !== "string") return null;

  const match = value.trim().match(
    /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?\s*(?:([+-])(\d{2}):?(\d{2})|Z)(?:\s+UTC)?$/i,
  );
  if (!match) return null;

  const [
    ,
    yearText,
    monthText,
    dayText,
    hourText,
    minuteText,
    secondText,
    fraction = "",
    offsetSign,
    offsetHourText,
    offsetMinuteText,
  ] = match;

  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const second = Number(secondText);
  const millisecond = Number(fraction.slice(0, 3).padEnd(3, "0"));
  const offsetHours = Number(offsetHourText ?? 0);
  const offsetMinutes = Number(offsetMinuteText ?? 0);

  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour > 23 ||
    minute > 59 ||
    second > 59 ||
    offsetHours > 23 ||
    offsetMinutes > 59
  ) {
    return null;
  }

  const localTime = new Date(
    Date.UTC(year, month - 1, day, hour, minute, second, millisecond),
  );
  if (
    localTime.getUTCFullYear() !== year ||
    localTime.getUTCMonth() !== month - 1 ||
    localTime.getUTCDate() !== day ||
    localTime.getUTCHours() !== hour ||
    localTime.getUTCMinutes() !== minute ||
    localTime.getUTCSeconds() !== second
  ) {
    return null;
  }

  const offset = (offsetHours * 60 + offsetMinutes) * 60_000;
  const utcTime =
    localTime.getTime() - (offsetSign === "+" ? offset : -offset);
  return new Date(utcTime).toISOString();
}

function optionalNumberInRange(
  value: unknown,
  min: number,
  max: number,
  exclusiveMax = false,
): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min) {
    return null;
  }
  if (exclusiveMax ? value >= max : value > max) return null;
  return value;
}

export function positionReportToVessel(input: unknown): Vessel | null {
  const envelope = asRecord(input);
  if (!envelope || envelope.MessageType !== "PositionReport") return null;

  const metadata = asRecord(envelope.MetaData);
  const message = asRecord(envelope.Message);
  const position = asRecord(message?.PositionReport);
  if (!metadata || !position) return null;

  const mmsi = metadata.MMSI;
  const id =
    typeof mmsi === "string"
      ? mmsi.trim()
      : typeof mmsi === "number" && Number.isFinite(mmsi)
        ? String(mmsi)
        : "";
  if (!id) return null;

  const lat = optionalNumberInRange(position.Latitude, -90, 90);
  const lon = optionalNumberInRange(position.Longitude, -180, 180);
  if (lat === null || lon === null) return null;

  const timestamp = parseTimestamp(metadata.time_utc);
  if (timestamp === null) return null;

  const shipName = metadata.ShipName;
  const name = typeof shipName === "string" ? shipName.trim() || null : null;

  return {
    id,
    name,
    lat,
    lon,
    speedKnots: optionalNumberInRange(position.Sog, 0, 102.2),
    courseDeg: optionalNumberInRange(position.Cog, 0, 360, true),
    timestamp,
    source: "aisstream",
  };
}
