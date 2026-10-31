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

type Waypoint = readonly [lat: number, lon: number];
type DemoRoute = readonly [
  Waypoint,
  Waypoint,
  Waypoint,
  Waypoint,
  Waypoint,
  Waypoint,
  Waypoint,
  Waypoint,
  Waypoint,
  Waypoint,
];

export type DemoVessel = Vessel & {
  route: DemoRoute;
};

const now = new Date();

export const DEMO_VESSELS: DemoVessel[] = [
  {
    id: "demo-1",
    name: "Демо-судно 1",
    lat: 51.015,
    lon: 1.43,
    speedKnots: 12,
    courseDeg: 120,
    timestamp: now.toISOString(),
    source: "demo",
    route: [
      [51.015, 1.43],
      [51.018, 1.45],
      [51.021, 1.47],
      [51.024, 1.49],
      [51.027, 1.51],
      [51.03, 1.53],
      [51.033, 1.55],
      [51.036, 1.57],
      [51.039, 1.59],
      [51.042, 1.61],
    ],
  },
  {
    id: "demo-2",
    name: "Демо-судно 2",
    lat: 51.04,
    lon: 1.62,
    speedKnots: 8.5,
    courseDeg: null,
    timestamp: now.toISOString(),
    source: "demo",
    route: [
      [51.04, 1.62],
      [51.037, 1.6],
      [51.034, 1.58],
      [51.031, 1.56],
      [51.028, 1.54],
      [51.025, 1.52],
      [51.022, 1.5],
      [51.019, 1.48],
      [51.016, 1.46],
      [51.013, 1.44],
    ],
  },
  {
    id: "demo-3",
    name: "Демо-судно 3",
    lat: 50.985,
    lon: 1.55,
    speedKnots: 14.2,
    courseDeg: null,
    timestamp: now.toISOString(),
    source: "demo",
    route: [
      [50.985, 1.55],
      [50.99, 1.56],
      [50.995, 1.57],
      [51.0, 1.58],
      [51.005, 1.59],
      [51.01, 1.6],
      [51.015, 1.61],
      [51.02, 1.62],
      [51.025, 1.63],
      [51.03, 1.64],
    ],
  },
];
