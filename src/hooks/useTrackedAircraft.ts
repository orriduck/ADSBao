import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AIRCRAFT_TRAFFIC_CONFIG, AVIATION_PROXY_BASES } from "@/config/aviation";
import { normalizeAdsbAircraft } from "@/models/aircraft/aircraftPositionsModel";
import { shouldShowAircraftLoadingOverlay } from "@/models/aircraft/aircraftLoadingOverlayModel";
import { resolveTrackedAircraftStatusUpdatedDate } from "@/models/aircraft/trackedAircraftStatusModel";
import { shouldAcceptTrackedPositionFrame } from "@/models/aircraft/freshTrackedFrameModel";
import { fetchFreshTrackedAircraftPayload } from "@/api/freshTrackedAircraftRequest";
import { createAircraftPositionClient } from "@/api/aircraftPositionClient";
import { airportApiClient } from "@/api";
import { normalizeRealtimeAircraftPayload } from "@/mechanisms/realtime/normalizeRealtimePayload";
import { resolveRealtimeStatusLabel } from "@/mechanisms/realtime/realtimeStatusModel";
import {
  getTrafficPoller,
  type TrafficPollState,
} from "@/mechanisms/realtime/TrafficPoller";

function normalizeTrackedPayload(payload: unknown) {
  const normalized = normalizeRealtimeAircraftPayload(payload);
  if (
    normalized.ac.length > 0 ||
    (payload &&
      typeof payload === "object" &&
      Array.isArray((payload as Record<string, unknown>).ac))
  ) {
    return normalized;
  }
  if (payload && typeof payload === "object" && !Array.isArray(payload)) {
    return { ac: [payload] };
  }
  return normalized;
}

function normalizeNearbyAircraft(payload: unknown, receiveTime: number) {
  const normalized = normalizeRealtimeAircraftPayload(payload);
  return normalized.ac.map((entry: any) =>
    normalizeAdsbAircraft(entry, {
      responseNow: normalized.now,
      receiveTime,
    }),
  );
}

function roundGridCoordinate(value: number) {
  const scaled = value / 0.01;
  const rounded = scaled < 0 ? Math.ceil(scaled - 0.5) : Math.floor(scaled + 0.5);
  const result = rounded * 0.01;
  return Object.is(result, -0) ? 0 : result;
}

async function fetchTrackedCallsignPayload(callsign: string) {
  const response = await fetch(
    `${AVIATION_PROXY_BASES.aircraftCallsign}/${encodeURIComponent(callsign)}`,
  );
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

export function useTrackedAircraft(
  callsign: unknown,
  {
    runStatus = "",
    bootstrapAircraft = null,
    bootstrapNearbyAircraft = null,
  }: {
    runStatus?: string;
    bootstrapAircraft?: Record<string, any> | null;
    bootstrapNearbyAircraft?: any[] | null;
  } = {},
) {
  const hasActiveQuery = Boolean(callsign);
  const normalizedCallsign = String(callsign || "").trim().toUpperCase();
  const callsignPollKey = normalizedCallsign ? `callsign:${normalizedCallsign}` : "";

  const [aircraft, setAircraft] = useState<any>(null);
  const [feedSource, setFeedSource] = useState("");
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [error, setError] = useState<any>(null);
  const [settled, setSettled] = useState(false);
  const [freshStartSettled, setFreshStartSettled] = useState(false);
  const [freshPositionBoundaryMs, setFreshPositionBoundaryMs] = useState<number | null>(null);
  const [pollVersion, setPollVersion] = useState(0);
  const [pollState, setPollState] = useState<TrafficPollState>("loading");
  const [nearbyAircraft, setNearbyAircraft] = useState<any[]>(
    () => bootstrapNearbyAircraft || [],
  );
  const [nearbyAirports, setNearbyAirports] = useState<any[]>([]);
  const [nearbyContextSettled, setNearbyContextSettled] = useState(
    () => Boolean(bootstrapNearbyAircraft?.length),
  );

  const activeCallsignRef = useRef(normalizedCallsign);
  const acceptedPositionTimeRef = useRef<number | null>(null);
  const freshPositionBoundaryRef = useRef<number | null>(null);
  const loadedAirportGridRef = useRef("");

  const applyTrackedPayload = useCallback(
    (
      payloadInput: unknown,
      {
        source = "",
        fetchedAt = "",
        stale = false,
      }: {
        source?: string;
        fetchedAt?: string;
        stale?: boolean;
      } = {},
    ) => {
      if (stale) return false;
      const payload = normalizeTrackedPayload(payloadInput);
      const matches = Array.isArray(payload.ac) ? payload.ac : [];
      const nextSource =
        typeof source === "string" && source
          ? source
          : typeof payload.source === "string"
            ? payload.source
            : "";
      if (matches.length === 0) {
        setFeedSource(nextSource);
        setError(null);
        setSettled(true);
        setPollVersion((value) => value + 1);
        return true;
      }

      const parsedFetchedAt = Date.parse(fetchedAt);
      const receiveTime = Number.isFinite(parsedFetchedAt)
        ? parsedFetchedAt
        : Date.now();
      const normalized = normalizeAdsbAircraft(pickFreshest(matches), {
        responseNow: payload.now,
        receiveTime,
      });
      if (
        !shouldAcceptTrackedPositionFrame({
          previousPositionTime: acceptedPositionTimeRef.current,
          incomingPositionTime: normalized.positionTime,
        })
      ) {
        return false;
      }
      const positionTime = Number(normalized.positionTime);
      acceptedPositionTimeRef.current = Number.isFinite(positionTime)
        ? positionTime
        : acceptedPositionTimeRef.current;
      if (freshPositionBoundaryRef.current == null) {
        freshPositionBoundaryRef.current = receiveTime;
        setFreshPositionBoundaryMs(receiveTime);
      }
      setFeedSource(nextSource);
      setError(null);
      setSettled(true);
      setPollVersion((value) => value + 1);
      setAircraft({
        ...normalized,
      });
      const statusUpdatedDate = resolveTrackedAircraftStatusUpdatedDate({
        aircraft: normalized,
        fetchedAt,
        feedSource: nextSource,
      });
      if (statusUpdatedDate) {
        setLastUpdated((prev) =>
          prev && prev.getTime() === statusUpdatedDate.getTime()
            ? prev
            : statusUpdatedDate,
        );
      }
      return true;
    },
    [],
  );

  useEffect(() => {
    if (!callsign) {
      setAircraft(null);
      setFeedSource("");
      setLastUpdated(null);
      setError(null);
      setSettled(false);
      setPollVersion(0);
      setNearbyAircraft(bootstrapNearbyAircraft || []);
      setNearbyAirports([]);
      setNearbyContextSettled(Boolean(bootstrapNearbyAircraft?.length));
      setFreshStartSettled(false);
      acceptedPositionTimeRef.current = null;
      freshPositionBoundaryRef.current = null;
      loadedAirportGridRef.current = "";
      setFreshPositionBoundaryMs(null);
      activeCallsignRef.current = "";
      return;
    }

    if (activeCallsignRef.current !== normalizedCallsign) {
      activeCallsignRef.current = normalizedCallsign;
      setAircraft(null);
      setFeedSource("");
      setLastUpdated(null);
      setError(null);
      setSettled(false);
      setPollVersion(0);
      setNearbyAircraft([]);
      setNearbyAirports([]);
      setNearbyContextSettled(false);
      setFreshStartSettled(false);
      acceptedPositionTimeRef.current = null;
      freshPositionBoundaryRef.current = null;
      loadedAirportGridRef.current = "";
      setFreshPositionBoundaryMs(null);
    }
  }, [bootstrapNearbyAircraft, callsign, normalizedCallsign]);

  // Initial fresh lookup on mount
  useEffect(() => {
    if (!normalizedCallsign) return undefined;
    let active = true;
    setFreshStartSettled(false);
    void fetchFreshTrackedAircraftPayload(normalizedCallsign)
      .then((payload) => {
        if (!active) return;
        applyTrackedPayload(payload, {
          source: typeof payload?.source === "string" ? payload.source : "live",
          fetchedAt: typeof payload?.fetchedAt === "string" ? payload.fetchedAt : "",
          stale: payload?.stale === true,
        });
      })
      .catch((nextError) => {
        if (active) setError(nextError);
      })
      .finally(() => {
        if (active) setFreshStartSettled(true);
      });
    return () => {
      active = false;
    };
  }, [applyTrackedPayload, normalizedCallsign]);

  // Ongoing foreground callsign polling (pauses automatically when tab is hidden)
  useEffect(() => {
    if (!hasActiveQuery || !freshStartSettled || !callsignPollKey) return undefined;
    const poller = getTrafficPoller();
    return poller.subscribe({
      key: callsignPollKey,
      pollMs: AIRCRAFT_TRAFFIC_CONFIG.trackedPollMs,
      backoffMaxMs: AIRCRAFT_TRAFFIC_CONFIG.pollBackoffMaxMs,
      fetcher: () => fetchTrackedCallsignPayload(normalizedCallsign),
      onFrame: ({ payload }) => {
        if (activeCallsignRef.current !== normalizedCallsign) return;
        applyTrackedPayload(payload, {
          source: typeof payload?.source === "string" ? payload.source : "",
          fetchedAt: typeof payload?.fetchedAt === "string" ? payload.fetchedAt : "",
          stale: payload?.stale === true,
        });
      },
      onError: (nextError) => {
        if (activeCallsignRef.current !== normalizedCallsign) return;
        setError(nextError);
      },
      onState: setPollState,
    });
  }, [applyTrackedPayload, callsignPollKey, freshStartSettled, hasActiveQuery, normalizedCallsign]);

  // Anchor coordinates for surrounding traffic & nearby airports
  const anchorLat = Number.isFinite(Number(aircraft?.lat))
    ? Number(aircraft.lat)
    : Number.isFinite(Number(bootstrapAircraft?.lat))
      ? Number(bootstrapAircraft?.lat)
      : null;
  const anchorLon = Number.isFinite(Number(aircraft?.lon))
    ? Number(aircraft.lon)
    : Number.isFinite(Number(bootstrapAircraft?.lon))
      ? Number(bootstrapAircraft?.lon)
      : null;

  const anchorGrid = useMemo(() => {
    if (anchorLat == null || anchorLon == null) return null;
    const gridLat = roundGridCoordinate(anchorLat);
    const gridLon = roundGridCoordinate(anchorLon);
    return {
      lat: gridLat,
      lon: gridLon,
      key: `nearby:${gridLat.toFixed(2)}:${gridLon.toFixed(2)}`,
    };
  }, [anchorLat, anchorLon]);

  // Poll surrounding 80nm traffic via stateless HTTP poller (shared across tabs, pauses when hidden)
  useEffect(() => {
    if (!hasActiveQuery || !anchorGrid) return undefined;
    const client = createAircraftPositionClient();
    const poller = getTrafficPoller();
    const pollKey = `positions:${anchorGrid.key}:${AIRCRAFT_TRAFFIC_CONFIG.rangeNm}`;
    return poller.subscribe({
      key: pollKey,
      pollMs: AIRCRAFT_TRAFFIC_CONFIG.trackedPollMs,
      backoffMaxMs: AIRCRAFT_TRAFFIC_CONFIG.pollBackoffMaxMs,
      fetcher: () =>
        client.fetchNearbyAircraft({
          lat: anchorGrid.lat,
          lon: anchorGrid.lon,
          distNm: AIRCRAFT_TRAFFIC_CONFIG.rangeNm,
        }),
      onFrame: ({ payload, receivedAt }) => {
        setNearbyAircraft(normalizeNearbyAircraft(payload, receivedAt));
        setNearbyContextSettled(true);
      },
    });
  }, [anchorGrid, hasActiveQuery]);

  // Load nearby airports from D1 once per grid cell change
  useEffect(() => {
    if (!hasActiveQuery || !anchorGrid) return undefined;
    if (loadedAirportGridRef.current === anchorGrid.key) return undefined;
    loadedAirportGridRef.current = anchorGrid.key;
    let active = true;
    void airportApiClient
      .fetchNearby({
        lat: anchorGrid.lat,
        lon: anchorGrid.lon,
        radiusNm: AIRCRAFT_TRAFFIC_CONFIG.rangeNm,
        limit: 100,
      })
      .then((airports) => {
        if (active && Array.isArray(airports)) setNearbyAirports(airports);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [anchorGrid, hasActiveQuery]);

  const retry = useCallback(() => {
    if (callsignPollKey) getTrafficPoller().retry(callsignPollKey);
  }, [callsignPollKey]);

  const waitingForRealtime = hasActiveQuery && !settled;
  const realtimeStatus = resolveRealtimeStatusLabel({
    available: hasActiveQuery,
    connectionState: pollState === "paused" ? "live" : pollState,
    settled,
  });

  return {
    aircraft,
    feedSource,
    lastUpdated,
    initialLoading: waitingForRealtime,
    loadingOverlayActive: shouldShowAircraftLoadingOverlay({
      initialLoading: waitingForRealtime,
    }),
    settled,
    error,
    lostSignal: runStatus === "lost_signal",
    pollVersion,
    visibilityRefreshVersion: 0,
    realtimeStatus,
    retry,
    nearbyAircraft,
    nearbyAirports,
    nearbyContextSettled,
    nearbyChannel: normalizedCallsign ? `nearby:${normalizedCallsign}` : "",
    freshPositionBoundaryMs,
  };
}

function pickFreshest(entries: any[]) {
  let best = entries[0];
  for (const entry of entries) {
    const a = Number(entry?.seen ?? Number.POSITIVE_INFINITY);
    const b = Number(best?.seen ?? Number.POSITIVE_INFINITY);
    if (a < b) best = entry;
  }
  return best;
}
