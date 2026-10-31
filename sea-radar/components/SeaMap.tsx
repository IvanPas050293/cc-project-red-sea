"use client";

import { useEffect, useRef } from "react";
import { MAP_CONFIG } from "../config/map-config";
import { DEMO_VESSEL } from "../config/vessels";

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

      const isCourseKnown = DEMO_VESSEL.courseDeg !== null;
      const marker = L.marker([DEMO_VESSEL.lat, DEMO_VESSEL.lon], {
        icon: L.divIcon({
          className: "vessel-marker-wrapper",
          html: `<span class="vessel-marker ${isCourseKnown ? "vessel-marker--course" : "vessel-marker--neutral"}" style="--course-deg: ${DEMO_VESSEL.courseDeg ?? 0}deg"></span>`,
          iconSize: [32, 32],
          iconAnchor: [16, 16],
        }),
        title: DEMO_VESSEL.name ?? DEMO_VESSEL.id,
        alt: DEMO_VESSEL.name ?? DEMO_VESSEL.id,
        keyboard: false,
      }).addTo(map);

      const markerElement = marker.getElement();
      markerElement?.setAttribute("data-vessel-id", DEMO_VESSEL.id);
      markerElement?.setAttribute(
        "data-icon",
        isCourseKnown ? "course" : "neutral",
      );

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
    <main className="map-screen">
      <div
        ref={mapContainerRef}
        className="map"
        role="region"
        aria-label="Карта пролива Дувр"
      />
      <aside className="map-panel" aria-label="Источник данных">
        Демонстрационные данные
      </aside>
    </main>
  );
}
