type LatLng = [number, number];
type MapBounds = [LatLng, LatLng];

export const MAP_CONFIG: {
  initialCenter: LatLng;
  initialZoom: number;
  regionBounds: MapBounds;
  tileUrl: string;
  attribution: string;
  maxZoom: number;
} = {
  initialCenter: [51.0, 1.45],
  initialZoom: 10,
  regionBounds: [
    [50.75, 0.95],
    [51.25, 1.95],
  ],
  tileUrl: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
  attribution:
    '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
  maxZoom: 19,
};
