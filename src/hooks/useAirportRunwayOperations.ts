import { useMemo, useRef } from "react";
import {
  ActiveRunwayTracker,
  type ActiveRunwayAnalysis,
} from "@/models/airport/activeRunwayModel";
import { buildRunwayMapFromSurfaceMap } from "@/models/airport/runwayAnnotationModel";
import {
  analyzeRunwayWind,
  type RunwayWindSummary,
} from "@/models/airport/runwayWindModel";
import {
  OnFinalTracker,
  type OnFinalAircraftEntry,
} from "@/models/airport/onFinalModel";

export type AirportRunwayOperations = {
  activeRunways: ActiveRunwayAnalysis | null;
  runwayWind: RunwayWindSummary | null;
  onFinalAircraft: OnFinalAircraftEntry[];
};

export function useAirportRunwayOperations({
  enabled = true,
  icao = "",
  iata = "",
  runwayMap = null,
  surfaceMap = null,
  aircraft = [],
  metar = null,
  airportElevationFt = null,
}: {
  enabled?: boolean;
  icao?: string;
  iata?: string;
  runwayMap?: Record<string, any> | null;
  surfaceMap?: Record<string, any> | null;
  aircraft?: readonly Record<string, any>[];
  metar?: Record<string, any> | null;
  airportElevationFt?: number | null;
}): AirportRunwayOperations {
  const effectiveRunwayMap = useMemo(() => {
    if (!enabled) return null;
    if (surfaceMap) {
      return buildRunwayMapFromSurfaceMap(surfaceMap, runwayMap) || runwayMap;
    }
    return runwayMap;
  }, [enabled, runwayMap, surfaceMap]);

  const activeRunwayTrackerRef = useRef<ActiveRunwayTracker | null>(null);
  const stableActiveRunwaysRef = useRef<ActiveRunwayAnalysis | null>(null);
  const onFinalTrackerRef = useRef<OnFinalTracker | null>(null);

  const activeRunways = useMemo(() => {
    if (!enabled || !effectiveRunwayMap?.runways?.length) {
      return null;
    }
    if (!activeRunwayTrackerRef.current) {
      activeRunwayTrackerRef.current = new ActiveRunwayTracker();
    }
    const next = activeRunwayTrackerRef.current.update({
      runwayMap: effectiveRunwayMap,
      aircraft,
      metar,
      airportElevationFt,
    });
    if (
      stableActiveRunwaysRef.current &&
      stableActiveRunwaysRef.current.signature === next.signature
    ) {
      return stableActiveRunwaysRef.current;
    }
    stableActiveRunwaysRef.current = next;
    return next;
  }, [aircraft, airportElevationFt, effectiveRunwayMap, enabled, metar]);

  const runwayWind = useMemo(() => {
    if (!enabled || !effectiveRunwayMap?.runways?.length) return null;
    return analyzeRunwayWind({
      runwayMap: effectiveRunwayMap,
      activeRunways,
      metar,
    });
  }, [activeRunways, effectiveRunwayMap, enabled, metar]);

  const onFinalAircraft = useMemo(() => {
    if (!enabled || !effectiveRunwayMap?.runways?.length) {
      return [];
    }
    if (!onFinalTrackerRef.current) {
      onFinalTrackerRef.current = new OnFinalTracker();
    }
    return onFinalTrackerRef.current.update({
      airportIcao: icao,
      airportIata: iata,
      runwayMap: effectiveRunwayMap,
      activeRunways,
      aircraft,
      airportElevationFt,
    });
  }, [activeRunways, aircraft, airportElevationFt, effectiveRunwayMap, enabled, iata, icao]);

  return {
    activeRunways,
    runwayWind,
    onFinalAircraft,
  };
}
