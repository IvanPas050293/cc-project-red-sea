"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { MAP_CONFIG } from "../config/map-config";
import {
  advanceDemoFleet,
  DEMO_TICK_MS,
  initializeDemoFleet,
  type DemoFleetState,
} from "../config/vessel-motion";
import { DEMO_VESSELS, type Vessel } from "../config/vessels";

type ViewState = "idle-demo" | "loading" | "success" | "empty" | "error";

type SnapshotMetadata = {
  collectedAt: string;
  windowSeconds: number;
  count: number;
  truncated: boolean;
};

type SnapshotSuccess = {
  ok: true;
  vessels: Vessel[];
  collectedAt: string;
  windowSeconds: number;
  count: number;
  truncated: boolean;
  reason: "window_elapsed" | "limit_reached";
};

type SnapshotFailure = {
  ok: false;
  error: { message: string };
};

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
  vessel: Vessel,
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
  vessel: Vessel,
) {
  const markerElement = marker.getElement();
  markerElement?.setAttribute("data-vessel-id", vessel.id);
  markerElement?.setAttribute(
    "data-icon",
    vessel.courseDeg === null ? "neutral" : "course",
  );
}

function getSourceLabel(
  viewState: ViewState,
  metadata: SnapshotMetadata | null,
): string {
  switch (viewState) {
    case "idle-demo":
      return "Демонстрационные данные";
    case "loading":
      return "Загрузка…";
    case "success":
    case "empty": {
      if (!metadata) return "Данных на карте нет";
      const truncatedSuffix = metadata.truncated
        ? " · остановлено на лимите 100"
        : "";
      return `AISStream · снимок за ${metadata.windowSeconds} с · получен ${formatTimestamp(metadata.collectedAt)} · судов: ${metadata.count} · выборка неполная${truncatedSuffix}`;
    }
    case "error":
      return "Данных на карте нет";
  }
}

export default function SeaMap() {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const [viewState, setViewState] = useState<ViewState>("idle-demo");
  const [selectedVesselId, setSelectedVesselId] = useState<string | null>(null);
  const [fleetState, setFleetState] = useState<DemoFleetState>(() =>
    initializeDemoFleet(DEMO_VESSELS, new Date().toISOString()),
  );
  const [snapshotVessels, setSnapshotVessels] = useState<Vessel[]>([]);
  const [snapshotMetadata, setSnapshotMetadata] =
    useState<SnapshotMetadata | null>(null);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const fleetStateRef = useRef(fleetState);
  const leafletRef = useRef<typeof import("leaflet") | null>(null);
  const mapRef = useRef<import("leaflet").Map | null>(null);
  const markersRef = useRef(new Map<string, import("leaflet").Marker>());
  const hasRecenteredRef = useRef(false);
  const activeRequestRef = useRef<AbortController | null>(null);
  const requestInProgressRef = useRef(false);

  const visibleVessels = useMemo<Vessel[]>(() => {
    if (viewState === "idle-demo") return fleetState.vessels;
    if (viewState === "success") return snapshotVessels;
    return [];
  }, [viewState, fleetState.vessels, snapshotVessels]);
  const selectedVessel =
    visibleVessels.find((vessel) => vessel.id === selectedVesselId) ?? null;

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
      mapRef.current = activeMap;

      L.tileLayer(MAP_CONFIG.tileUrl, {
        attribution: MAP_CONFIG.attribution,
        maxZoom: MAP_CONFIG.maxZoom,
      }).addTo(activeMap);

      resizeObserver = new ResizeObserver(() => {
        map?.invalidateSize({ pan: false });
      });
      resizeObserver.observe(container);
      setMapReady(true);
    });

    return () => {
      disposed = true;
      activeRequestRef.current?.abort();
      resizeObserver?.disconnect();
      map?.remove();
      markersRef.current.clear();
      mapRef.current = null;
      leafletRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (viewState !== "idle-demo") return;

    const startTimestamp = new Date().toISOString();
    const initialState = initializeDemoFleet(DEMO_VESSELS, startTimestamp);
    fleetStateRef.current = initialState;
    setFleetState(initialState);

    const intervalId = window.setInterval(() => {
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
  }, [viewState]);

  useEffect(() => {
    const leaflet = leafletRef.current;
    const map = mapRef.current;
    if (!leaflet || !mapReady || !map) return;

    const activeIds = new Set(visibleVessels.map((vessel) => vessel.id));
    for (const [id, marker] of markersRef.current) {
      if (activeIds.has(id)) continue;
      marker.off();
      marker.remove();
      markersRef.current.delete(id);
    }

    for (const vessel of visibleVessels) {
      let marker = markersRef.current.get(vessel.id);
      if (!marker) {
        marker = leaflet.marker([vessel.lat, vessel.lon], {
          icon: createVesselIcon(leaflet, vessel),
          title: vessel.name ?? vessel.id,
          alt: vessel.name ?? vessel.id,
          keyboard: false,
        });
        marker.on("click", () => setSelectedVesselId(vessel.id));
        marker.addTo(map);
        markersRef.current.set(vessel.id, marker);
      } else {
        marker.setLatLng([vessel.lat, vessel.lon]);
        marker.setIcon(createVesselIcon(leaflet, vessel));
      }
      updateMarkerAttributes(marker, vessel);
    }
  }, [visibleVessels, mapReady]);

  useEffect(() => {
    if (
      viewState !== "success" ||
      snapshotVessels.length === 0 ||
      hasRecenteredRef.current ||
      !mapReady
    ) {
      return;
    }

    mapRef.current?.setView(MAP_CONFIG.initialCenter, MAP_CONFIG.initialZoom);
    hasRecenteredRef.current = true;
  }, [viewState, snapshotVessels, mapReady]);

  const loadRealVessels = async () => {
    if (requestInProgressRef.current) return;

    requestInProgressRef.current = true;
    activeRequestRef.current?.abort();
    const controller = new AbortController();
    activeRequestRef.current = controller;
    setViewState("loading");
    setSnapshotVessels([]);
    setSnapshotMetadata(null);
    setRequestError(null);
    setSelectedVesselId(null);

    try {
      const response = await fetch("/api/snapshot", {
        method: "GET",
        signal: controller.signal,
      });
      const payload = (await response.json()) as SnapshotSuccess | SnapshotFailure;

      if (!response.ok || !payload.ok) {
        const message = payload.ok
          ? "Внутренняя ошибка сервера"
          : payload.error.message;
        throw new Error(message);
      }

      setSnapshotVessels(payload.vessels);
      setSnapshotMetadata({
        collectedAt: payload.collectedAt,
        windowSeconds: payload.windowSeconds,
        count: payload.count,
        truncated: payload.truncated,
      });
      setViewState(payload.vessels.length > 0 ? "success" : "empty");
    } catch (error) {
      if (controller.signal.aborted) return;
      setRequestError(
        error instanceof Error ? error.message : "Внутренняя ошибка сервера",
      );
      setViewState("error");
    } finally {
      if (activeRequestRef.current === controller) {
        activeRequestRef.current = null;
      }
      requestInProgressRef.current = false;
    }
  };

  return (
    <main className="map-screen">
      <div
        ref={mapContainerRef}
        className="map"
        role="region"
        aria-label="Карта пролива Дувр"
      />
      <aside className="map-panel" aria-label="Источник данных и сведения о судне">
        <button
          type="button"
          className="snapshot-button"
          onClick={loadRealVessels}
          disabled={viewState === "loading"}
        >
          Загрузить настоящие позиции
        </button>
        <p className="map-panel__source">
          {getSourceLabel(viewState, snapshotMetadata)}
        </p>
        {viewState === "empty" && (
          <p className="map-panel__message" role="status">
            За время сбора позиции не получены
          </p>
        )}
        {viewState === "error" && (
          <p className="map-panel__message" role="alert">
            Не удалось получить данные: {requestError}
          </p>
        )}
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
