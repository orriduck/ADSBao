import { useEffect, useMemo, useRef, useState } from "react";
import { AIRCRAFT_TRAFFIC_CONFIG } from "../config/aviation";
import {
  normalizeAircraftSnapshot,
  resolveLastSuccessfulPositionDate,
} from "@/models/aircraft/aircraftPositionsModel";
import { shouldShowAircraftLoadingOverlay } from "@/models/aircraft/aircraftLoadingOverlayModel";
import { createAircraftTraceTracker } from "@/models/aircraft/aircraftTraceModel";
import {
  hasFiniteFlightPosition,
  normalizeLatitude,
  normalizeLongitude,
} from "@/models/aircraft/flightTrackingContextModel";
import { createAircraftPositionClient } from "@/api/aircraftPositionClient";
import { normalizeRealtimeAircraftPayload } from "@/mechanisms/realtime/normalizeRealtimePayload";
import { shouldResetNearMeRefreshContent } from "@/models/airport/nearMeRefreshModel";
import {
  getTrafficPoller,
  type TrafficPollState,
} from "@/mechanisms/realtime/TrafficPoller";
import { resolveRealtimeStatusLabel } from "@/mechanisms/realtime/realtimeStatusModel";

const MAX_AIRCRAFT_RANGE_NM = 250;

const normalizeAircraftRangeNm = (value: unknown) => {
  const number = Number(value);
  if (!Number.isFinite(number)) return AIRCRAFT_TRAFFIC_CONFIG.rangeNm;
  return Math.max(1, Math.min(MAX_AIRCRAFT_RANGE_NM, number));
};

function roundGridCoordinate(value: number) {
  const scaled = value / 0.01;
  const rounded = scaled < 0 ? Math.ceil(scaled - 0.5) : Math.floor(scaled + 0.5);
  const result = rounded * 0.01;
  return Object.is(result, -0) ? 0 : result;
}

function sourceFromAircraftPayload(payload: Record<string, any>) {
  if (typeof payload.source === "string" && payload.source.trim()) {
    return payload.source.trim();
  }
  return "";
}

function statusFromAircraftPayload(payload: Record<string, any>) {
  return payload.stale === true ? "infer" : "live";
}

function hasAircraftPayload(payload: unknown): payload is Record<string, any> {
  if (!payload || typeof payload !== "object") return false;
  const record = payload as Record<string, unknown>;
  return Array.isArray(record.ac) || Array.isArray(record.aircraft);
}

export function useAircraftPositions(
  _icao: unknown,
  lat: unknown,
  lon: unknown,
  options: Record<string, any> = {},
) {
  const realtimeEnabled = options?.realtime !== false;
  const retainPreviousOnChannelChange =
    options?.retainPreviousOnChannelChange === true;
  const distNm = normalizeAircraftRangeNm(options?.distNm);
  const queryLat = normalizeLatitude(lat);
  const queryLon = normalizeLongitude(lon);
  const hasActiveQuery = hasFiniteFlightPosition({ lat: queryLat, lon: queryLon });
  const [aircraft, setAircraft] = useState<any[]>([]);
  const [settled, setSettled] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [feedStatus, setFeedStatus] = useState("live");
  const [feedSource, setFeedSource] = useState("");
  const [pollState, setPollState] = useState<TrafficPollState>("loading");
  const [channelRefreshPending, setChannelRefreshPending] = useState(false);
  const traceTrackerRef = useRef(createAircraftTraceTracker());
  const channelKeyRef = useRef("");
  const settledRef = useRef(false);

  useEffect(() => {
    settledRef.current = settled;
  }, [settled]);

  const channel = useMemo(() => {
    if (!hasActiveQuery || queryLat == null || queryLon == null) return "";
    const gridLat = roundGridCoordinate(queryLat);
    const gridLon = roundGridCoordinate(queryLon);
    return `nearby:${gridLat.toFixed(2)}:${gridLon.toFixed(2)}`;
  }, [hasActiveQuery, queryLat, queryLon]);

  const channelKey = channel ? `positions:${channel}:${distNm}` : "";

  useEffect(() => {
    if (!hasActiveQuery) {
      channelKeyRef.current = "";
      traceTrackerRef.current.clear();
      setAircraft([]);
      setSettled(false);
      setLastUpdated(null);
      setFeedStatus("live");
      setFeedSource("");
      setPollState("loading");
      setChannelRefreshPending(false);
      return;
    }

    if (channelKeyRef.current !== channelKey) {
      const resetContent = shouldResetNearMeRefreshContent({
        preservePrevious: retainPreviousOnChannelChange,
        hasSettledContent: settledRef.current,
      });
      channelKeyRef.current = channelKey;
      setChannelRefreshPending(true);
      if (resetContent) {
        traceTrackerRef.current.clear();
        setAircraft([]);
        setSettled(false);
        setLastUpdated(null);
        setFeedStatus("live");
        setFeedSource("");
      }
    }
  }, [channelKey, hasActiveQuery, retainPreviousOnChannelChange]);

  useEffect(() => {
    if (!hasActiveQuery || !realtimeEnabled || !channelKey) return undefined;

    const client = createAircraftPositionClient();
    const poller = getTrafficPoller();
    const requestChannel = channelKey;

    return poller.subscribe({
      key: requestChannel,
      pollMs: AIRCRAFT_TRAFFIC_CONFIG.pollMs,
      backoffMaxMs: AIRCRAFT_TRAFFIC_CONFIG.pollBackoffMaxMs,
      fetcher: () =>
        client.fetchNearbyAircraft({
          lat: queryLat,
          lon: queryLon,
          distNm,
        }),
      onFrame: ({ payload: rawPayload, receivedAt }) => {
        if (channelKeyRef.current !== requestChannel) return;
        if (!hasAircraftPayload(rawPayload)) return;
        const payload = normalizeRealtimeAircraftPayload(rawPayload);
        const snapshot = normalizeAircraftSnapshot({ json: payload, receiveTime: receivedAt });
        const nextAircraft = traceTrackerRef.current.update(snapshot, receivedAt);
        setAircraft(nextAircraft);
        setFeedStatus(statusFromAircraftPayload(payload));
        setFeedSource(sourceFromAircraftPayload(payload));
        const statusUpdatedDate = resolveLastSuccessfulPositionDate(snapshot);
        if (statusUpdatedDate) {
          setLastUpdated((prev) =>
            prev && prev.getTime() === statusUpdatedDate.getTime()
              ? prev
              : statusUpdatedDate,
          );
        }
        setChannelRefreshPending(false);
        setSettled(true);
      },
      onError: (error) => {
        if (channelKeyRef.current !== requestChannel) return;
        setFeedStatus("error");
        setChannelRefreshPending(false);
        setSettled(true);
        console.warn("[aircraft-positions] traffic poll failed", error);
      },
      onState: setPollState,
    });
  }, [channelKey, distNm, hasActiveQuery, queryLat, queryLon, realtimeEnabled]);

  const waitingForRealtime = hasActiveQuery && channelRefreshPending;
  const initialLoading =
    waitingForRealtime &&
    shouldResetNearMeRefreshContent({
      preservePrevious: retainPreviousOnChannelChange,
      hasSettledContent: settled,
    });
  const realtimeStatus = resolveRealtimeStatusLabel({
    available: hasActiveQuery && realtimeEnabled,
    connectionState: pollState === "paused" ? "live" : pollState,
    settled,
  });

  return {
    aircraft,
    loading: waitingForRealtime,
    initialLoading,
    loadingOverlayActive: shouldShowAircraftLoadingOverlay({
      initialLoading,
    }),
    settled,
    lastUpdated,
    feedStatus,
    feedSource,
    realtimeActive: pollState === "live" || pollState === "stale",
    realtimeStatus,
    nearbyAirports: [] as any[],
    nearbyChannel: channel,
  };
}
