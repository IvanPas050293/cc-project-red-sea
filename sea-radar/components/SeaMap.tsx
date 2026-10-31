"use client";

import { useEffect, useRef, useState } from "react";
import { MAP_CONFIG } from "../config/map-config";
import {
  advanceDemoFleet,
  DEMO_TICK_MS,
  initializeDemoFleet,
  type DemoFleetState,
} from "../config/vessel-motion";
import { DEMO_VESSELS, type DemoVessel } from "../config/vessels";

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

function createVesselIcon(
  leaflet: typeof import("leaflet"),
  vessel: DemoVessel,
) {
  const isCourseKnown = vessel.courseDeg !== null;

  return leaflet.divIcon({
    className: "vessel-marker-wrapper",
    html: `<span class="vessel-marker ${isCourseKnown ? "vessel-marker--course" : "vessel-marker--neutral"}" style="--course-deg: ${vessel.courseDeg ?? 0}deg"></span>`,
    iconSize: [32, 32],
    iconAnchor: [16, 16],
  });
}

function updateMarkerAttributes(
  marker: import("leaflet").Marker,
  vessel: DemoVessel,
) {
  const markerElement = marker.getElement();
  markerElement?.setAttribute("data-vessel-id", vessel.id);
  markerElement?.setAttribute(
    "data-icon",
    vessel.courseDeg === null ? "neutral" : "course",
  );
}

export default function SeaMap() {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const [selectedVesselId, setSelectedVesselId] = useState<string | null>(null);
  const [fleetState, setFleetState] = useState<DemoFleetState>(() =>
    initializeDemoFleet(DEMO_VESSELS, new Date().toISOString()),
  );
  const fleetStateRef = useRef(fleetState);
  const leafletRef = useRef<typeof import("leaflet") | null>(null);
  const markersRef = useRef(new Map<string, import("leaflet").Marker>());
  const selectedVessel =
    fleetState.vessels.find((vessel) => vessel.id === selectedVesselId) ?? null;

  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container) return;

    let disposed = false;
    let map: import("leaflet").Map | undefined;
    let resizeObserver: ResizeObserver | undefined;

    void import("leaflet").then((L) => {
      if (disposed) return;
      leafletRef.current = L;

      const bounds = L.latLngBounds(
        MAP_CONFIG.regionBounds[0],
        MAP_CONFIG.regionBounds[1],
      );

      const activeMap = L.map(container, {
        maxBounds: bounds,
        maxBoundsViscosity: 1,
      }).setView(MAP_CONFIG.initialCenter, MAP_CONFIG.initialZoom);
      map = activeMap;

      L.tileLayer(MAP_CONFIG.tileUrl, {
        attribution: MAP_CONFIG.attribution,
        maxZoom: MAP_CONFIG.maxZoom,
      }).addTo(activeMap);

      fleetStateRef.current.vessels.forEach((vessel) => {
        const marker = L.marker([vessel.lat, vessel.lon], {
          icon: createVesselIcon(L, vessel),
          title: vessel.name ?? vessel.id,
          alt: vessel.name ?? vessel.id,
          keyboard: false,
        }).addTo(activeMap);

        marker.on("click", () => {
          setSelectedVesselId(vessel.id);
        });
        markersRef.current.set(vessel.id, marker);
        updateMarkerAttributes(marker, vessel);
      });

      resizeObserver = new ResizeObserver(() => {
        map?.invalidateSize({ pan: false });
      });
      resizeObserver.observe(container);
    });

    return () => {
      disposed = true;
      resizeObserver?.disconnect();
      map?.remove();
      markersRef.current.clear();
      leafletRef.current = null;
    };
  }, []);

  useEffect(() => {
    const startTimestamp = new Date().toISOString();
    const initialState = initializeDemoFleet(DEMO_VESSELS, startTimestamp);
    fleetStateRef.current = initialState;
    setFleetState(initialState);

    let intervalId: number;
    intervalId = window.setInterval(() => {
      const nextState = advanceDemoFleet(
        fleetStateRef.current,
        new Date().toISOString(),
      );
      if (nextState === fleetStateRef.current) {
        window.clearInterval(intervalId);
        return;
      }

      fleetStateRef.current = nextState;
      setFleetState(nextState);

      if (nextState.vessels.every((vessel) => vessel.speedKnots === 0)) {
        window.clearInterval(intervalId);
      }
    }, DEMO_TICK_MS);

    return () => window.clearInterval(intervalId);
  }, []);

  useEffect(() => {
    const leaflet = leafletRef.current;
    if (!leaflet) return;

    fleetState.vessels.forEach((vessel) => {
      const marker = markersRef.current.get(vessel.id);
      if (!marker) return;

      marker.setLatLng([vessel.lat, vessel.lon]);
      marker.setIcon(createVesselIcon(leaflet, vessel));
      updateMarkerAttributes(marker, vessel);
    });
  }, [fleetState]);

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
