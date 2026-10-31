export type Vessel = {
  id: string;
  name: string | null;
  lat: number;
  lon: number;
  speedKnots: number | null;
  courseDeg: number | null;
  timestamp: string;
  source: "demo" | "aisstream";
};

const now = new Date();

export const DEMO_VESSEL: Vessel = {
  id: "demo-1",
  name: "Демо-судно 1",
  lat: 51.05,
  lon: 1.5,
  speedKnots: 12,
  courseDeg: 120,
  timestamp: now.toISOString(),
  source: "demo",
};
