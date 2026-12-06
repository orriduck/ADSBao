import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  trackingRunApiClient,
  type TrackingObservation,
  type TrackingRun,
} from "@/api";
import { AIRCRAFT_TRAFFIC_CONFIG } from "@/config/aviation";
import { flightTrackingService } from "@/services";

const TRACKING_REFRESH_MS = 10_000;

export function useTrackingRun(callsign: string) {
  const [run, setRun] = useState<TrackingRun | null>(null);
  const [observations, setObservations] = useState<TrackingObservation[]>([]);
  const [error, setError] = useState<unknown>(null);
  const refreshRef = useRef<() => Promise<void>>(async () => undefined);
  const refresh = useCallback(() => refreshRef.current(), []);

  useEffect(() => {
    let disposed = false;
    let timer = 0;
    let hiddenTimer = 0;
    let paused = typeof document !== "undefined" ? document.hidden : false;
    let inFlight: Promise<void> | null = null;
    let currentRun: TrackingRun | null = null;
    let currentCursor = "";
    let currentObservations: TrackingObservation[] = [];
    const controller = new AbortController();

    setRun(null);
    setObservations([]);
    setError(null);
    if (!callsign) {
      refreshRef.current = async () => undefined;
      return () => controller.abort();
    }

    const load = async () => {
      if (inFlight) return inFlight;
      inFlight = (async () => {
        try {
          const snapshot = currentRun
            ? await flightTrackingService.readDelta(currentRun, currentCursor, controller.signal)
            : await flightTrackingService.bootstrapRun(callsign, controller.signal);
          if (disposed) return;
          currentRun = snapshot.run;
          currentCursor = snapshot.observationCursor;
          currentObservations = currentRun && currentObservations.length > 0
            ? trackingRunApiClient.mergeObservations(currentObservations, snapshot.observations)
            : snapshot.observations;
          setRun(currentRun);
          setObservations(currentObservations);
          setError(null);
        } catch (nextError) {
          if (!disposed && !(nextError instanceof DOMException && nextError.name === "AbortError")) setError(nextError);
        }
      })().finally(() => { inFlight = null; });
      return inFlight;
    };
    refreshRef.current = load;

    const scheduleNext = () => {
      if (disposed || paused) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(tick, TRACKING_REFRESH_MS);
    };

    const tick = async () => {
      if (disposed || paused) return;
      await load();
      scheduleNext();
    };

    const onVisibilityChange = () => {
      if (typeof document === "undefined") return;
      if (document.hidden) {
        if (hiddenTimer || paused) return;
        hiddenTimer = window.setTimeout(() => {
          hiddenTimer = 0;
          if (!document.hidden) return;
          paused = true;
          window.clearTimeout(timer);
          timer = 0;
        }, AIRCRAFT_TRAFFIC_CONFIG.hiddenPollGraceMs);
        return;
      }
      if (hiddenTimer) {
        window.clearTimeout(hiddenTimer);
        hiddenTimer = 0;
      }
      if (paused) {
        paused = false;
        void tick();
      }
    };

    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", onVisibilityChange);
    }
    if (!paused) {
      void tick();
    }

    return () => {
      disposed = true;
      controller.abort();
      window.clearTimeout(timer);
      window.clearTimeout(hiddenTimer);
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", onVisibilityChange);
      }
      refreshRef.current = async () => undefined;
    };
  }, [callsign]);

  const traceHistory = useMemo(
    () => observations.map(({ aircraft, receivedAt }) => ({
      ...(aircraft || {}),
      timestampMs: Date.parse(String(receivedAt || "")),
    })).filter((point) => Number.isFinite(Number(point.timestampMs))),
    [observations],
  );

  return { run, error, refresh, traceHistory };
}
