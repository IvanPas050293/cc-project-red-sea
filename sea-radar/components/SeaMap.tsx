"use client";

import { useEffect, useRef, useState } from "react";
import { MAP_CONFIG } from "../config/map-config";
import { DEMO_VESSEL } from "../config/vessels";

function formatSpeed(speedKnots: number | null): string {
  if (speedKnots === null) return "Нет данных";
  return `${Number(speedKnots.toFixed(1))} уз`;
}

function formatCourse(courseDeg: number | null): string {
  if (courseDeg === null) return "Нет данных";
  return `${Math.round(courseDeg) % 360}°`;
}

function formatTimestamp(timestamp: string): string {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "Нет данных";

  const time = new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).format(date);

  return `${time} UTC`;
}

export default function SeaMap() {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const [selectedVesselId, setSelectedVesselId] = useState<string | null>(null);
  const selectedVessel =
    selectedVesselId === DEMO_VESSEL.id ? DEMO_VESSEL : null;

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

      marker.on("click", () => {
        setSelectedVesselId(DEMO_VESSEL.id);
      });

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
      <aside className="map-panel" aria-label="Источник данных и сведения о судне">
        <p className="map-panel__source">Демонстрационные данные</p>
        {selectedVessel && (
          <section className="vessel-card" aria-label="Карточка судна">
            <h2 className="vessel-card__title">Судно {selectedVessel.id}</h2>
            <dl className="vessel-card__details">
              <dt>Идентификатор</dt>
              <dd>{selectedVessel.id}</dd>
              <dt>Название</dt>
              <dd>{selectedVessel.name ?? "Нет данных"}</dd>
              <dt>Координаты</dt>
              <dd>
                {selectedVessel.lat.toFixed(5)}, {selectedVessel.lon.toFixed(5)}
              </dd>
              <dt>Скорость</dt>
              <dd>{formatSpeed(selectedVessel.speedKnots)}</dd>
              <dt>Курс</dt>
              <dd>{formatCourse(selectedVessel.courseDeg)}</dd>
              <dt>Время сообщения</dt>
              <dd>{formatTimestamp(selectedVessel.timestamp)}</dd>
              <dt>Источник</dt>
              <dd>
                {selectedVessel.source === "demo"
                  ? "Демонстрационные данные"
                  : "AISStream"}
              </dd>
            </dl>
          </section>
        )}
      </aside>
    </main>
  );
}
