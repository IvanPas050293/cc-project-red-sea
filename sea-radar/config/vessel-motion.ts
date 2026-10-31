import type { DemoVessel } from "./vessels";

export const DEMO_TICK_MS = 2000;

export type DemoFleetState = {
  vessels: DemoVessel[];
  nextWaypointIndices: Record<string, number>;
};

export function initialBearing(
  [startLat, startLon]: readonly [number, number],
  [endLat, endLon]: readonly [number, number],
): number {
  const startLatitude = (startLat * Math.PI) / 180;
  const endLatitude = (endLat * Math.PI) / 180;
  const longitudeDifference = ((endLon - startLon) * Math.PI) / 180;

  const y =
    Math.sin(longitudeDifference) * Math.cos(endLatitude);
  const x =
    Math.cos(startLatitude) * Math.sin(endLatitude) -
    Math.sin(startLatitude) *
      Math.cos(endLatitude) *
      Math.cos(longitudeDifference);

  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export function initializeDemoFleet(
  demoVessels: readonly DemoVessel[],
  timestamp: string,
): DemoFleetState {
  const nextWaypointIndices: Record<string, number> = {};
  const vessels = demoVessels.map((vessel) => {
    nextWaypointIndices[vessel.id] = 1;
    const [lat, lon] = vessel.route[0];

    return {
      ...vessel,
      lat,
      lon,
      courseDeg: initialBearing(vessel.route[0], vessel.route[1]),
      timestamp,
    };
  });

  return { vessels, nextWaypointIndices };
}

export function advanceDemoFleet(
  state: DemoFleetState,
  timestamp: string,
): DemoFleetState {
  const nextWaypointIndices = { ...state.nextWaypointIndices };
  let advanced = false;

  const vessels = state.vessels.map((vessel) => {
    const nextWaypointIndex = nextWaypointIndices[vessel.id];
    if (nextWaypointIndex >= vessel.route.length) return vessel;

    const [previousLat, previousLon] = vessel.route[nextWaypointIndex - 1];
    const [lat, lon] = vessel.route[nextWaypointIndex];
    const reachedFinalWaypoint = nextWaypointIndex === vessel.route.length - 1;
    nextWaypointIndices[vessel.id] = nextWaypointIndex + 1;
    advanced = true;

    return {
      ...vessel,
      lat,
      lon,
      courseDeg: initialBearing(
        [previousLat, previousLon],
        [lat, lon],
      ),
      timestamp,
      speedKnots: reachedFinalWaypoint ? 0 : vessel.speedKnots,
    };
  });

  return advanced ? { vessels, nextWaypointIndices } : state;
}
