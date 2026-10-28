"use client";

import { useEffect, useRef } from "react";
import { MAP_CONFIG } from "./map-config";

export default function SeaMap() {
  const mapContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container) return;

    let disposed = false;
    let map: import("leaflet").Map | undefined;
    let resizeObserver: ResizeObserver | undefined;

    void import("leaflet").then((L) => {
      if (disposed) return;

      const bounds = L.latLngBounds(
        MAP_CONFIG.regionBounds[0],
        MAP_CONFIG.regionBounds[1],
      );

      map = L.map(container, {
        maxBounds: bounds,
        maxBoundsViscosity: 1,
      }).setView(MAP_CONFIG.initialCenter, MAP_CONFIG.initialZoom);

      L.tileLayer(MAP_CONFIG.tileUrl, {
        attribution: MAP_CONFIG.attribution,
        maxZoom: MAP_CONFIG.maxZoom,
      }).addTo(map);

      resizeObserver = new ResizeObserver(() => {
        map?.invalidateSize({ pan: false });
      });
      resizeObserver.observe(container);
    });

    return () => {
      disposed = true;
      resizeObserver?.disconnect();
      map?.remove();
    };
  }, []);

  return (
    <main
      ref={mapContainerRef}
      className="map"
      role="region"
      aria-label="Карта пролива Дувр"
    />
  );
}
