import { useEffect, useMemo, useRef, useState } from "react";
import { subscribeMapInteractionGate } from "@/mechanisms/map/mapInteractionGate";
import {
  getContextTilesForBounds,
} from "@/models/airport/aviationContextTileModel";
import { createRequestCache } from "@/utils/requestCache";

type ContextTileRecord = Record<string, any>;

const FRONTEND_CACHE_TTL_MS = 5 * 60 * 1000;
// Keep the restored airspace payload separate from the legacy empty-tile cache.
const AIRSPACE_CONTEXT_CACHE_VERSION = "2";
const tileRequestCache = createRequestCache<ContextTileRecord>({
  ttlMs: FRONTEND_CACHE_TTL_MS,
});

function tilePath(resource: string, tile: ContextTileRecord) {
  const path = `/api/${resource}/${tile.z}/${tile.x}/${tile.y}`;
  return resource === "airspace"
    ? `${path}?v=${AIRSPACE_CONTEXT_CACHE_VERSION}`
    : path;
}

function tileSignature(tile: ContextTileRecord) {
  return `${tile.z}/${tile.x}/${tile.y}`;
}

function uniqueBy<T>(items: T[] = [], keyFn: (item: T) => unknown): T[] {
  const seen = new Set();
  const output: T[] = [];
  for (const item of items) {
    const key = keyFn(item);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    output.push(item);
  }
  return output;
}

function collectContextTileRecords(payloads: ContextTileRecord[]) {
  return {
    airspaces: uniqueBy(
      payloads.flatMap((payload) => payload.airspaces || []),
      (item) => item?.id || item?.name,
    ),
    navaids: uniqueBy(
      payloads.flatMap((payload) => payload.navaids || []),
      (item) => item?.id || `${item?.ident}:${item?.lat}:${item?.lon}`,
    ),
    navaidCounts: uniqueBy(
      payloads.flatMap((payload) => payload.navaidCounts || []),
      (item) => item?.key || `${item?.z}:${item?.x}:${item?.y}`,
    ),
    waypoints: uniqueBy(
      payloads.flatMap((payload) => payload.waypoints || []),
      (item) => item?.id || `${item?.name}:${item?.lat}:${item?.lon}`,
    ),
  };
}

async function fetchTile(url: string) {
  return tileRequestCache.request(url, () =>
    fetch(url).then(async (response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    }),
  );
}

export function useAviationContextTiles({
  map = null,
  enabled = false,
  airspacesEnabled = false,
  navaidsEnabled = false,
  navaidCountsEnabled = false,
  waypointsEnabled = false,
  refreshKey = "",
}: ContextTileRecord = {}) {
  const [tiles, setTiles] = useState<ContextTileRecord[]>([]);
  const [airspaces, setAirspaces] = useState<ContextTileRecord[]>([]);
  const [navaids, setNavaids] = useState<ContextTileRecord[]>([]);
  const [navaidCounts, setNavaidCounts] = useState<ContextTileRecord[]>([]);
  const [waypoints, setWaypoints] = useState<ContextTileRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const lastTileSignatureRef = useRef<string | null>(null);

  useEffect(() => {
    if (!map || !enabled) {
      setTiles([]);
      lastTileSignatureRef.current = null;
      return undefined;
    }

    const updateTiles = () => {
      let nextTiles: ContextTileRecord[] = [];
      try {
        nextTiles = getContextTilesForBounds({
          bounds: map.getBounds?.(),
          zoom: map.getZoom?.(),
        });
      } catch {
        return;
      }
      const signature = nextTiles.map(tileSignature).join("|");
      if (signature === lastTileSignatureRef.current) return;
      lastTileSignatureRef.current = signature;
      setTiles(nextTiles);
    };

    const frame = window.requestAnimationFrame(updateTiles);
    // The first animation frame can run before Leaflet has committed its
    // initial bounds. Re-run once its view is actually ready so a stationary
    // first load still requests its viewport context (including airspace).
    map.whenReady?.(updateTiles);
    const readyRetry = window.setTimeout(updateTiles, 350);
    // Gate tile boundary checks behind map interaction settle so continuous
    // wheel/pinch zoom never triggers mid-gesture React re-renders or fetches.
    const unsubscribeGate = subscribeMapInteractionGate(map, {
      onSettle: updateTiles,
    });
    map.on?.("load", updateTiles);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(readyRetry);
      unsubscribeGate();
      map.off?.("load", updateTiles);
    };
  }, [enabled, map, refreshKey]);

  const requestUrls = useMemo(() => {
    if (!enabled || tiles.length === 0) return [];
    return tiles.flatMap((tile) => {
      const urls: string[] = [];
      if (airspacesEnabled) urls.push(tilePath("airspace", tile));
      if (navaidsEnabled) urls.push(tilePath("navaids", tile));
      if (navaidCountsEnabled) urls.push(tilePath("navaid-counts", tile));
      if (waypointsEnabled) urls.push(tilePath("waypoints", tile));
      return urls;
    });
  }, [
    airspacesEnabled,
    enabled,
    navaidCountsEnabled,
    navaidsEnabled,
    tiles,
    waypointsEnabled,
  ]);

  useEffect(() => {
    let cancelled = false;
    if (requestUrls.length === 0) {
      setAirspaces([]);
      setNavaids([]);
      setNavaidCounts([]);
      setWaypoints([]);
      setLoading(false);
      setError(null);
      return undefined;
    }

    setLoading(true);
    setError(null);

    void Promise.allSettled(requestUrls.map(fetchTile))
      .then((results) => {
        if (cancelled) return;
        const payloads = results.flatMap((result) =>
          result.status === "fulfilled" ? [result.value] : [],
        );
        const rejected = results.find(
          (result) => result.status === "rejected",
        );
        if (rejected) setError(rejected.reason);
        if (payloads.length === 0 && rejected) throw rejected.reason;
        const next = collectContextTileRecords(payloads);
        setAirspaces(next.airspaces);
        setNavaids(next.navaids);
        setNavaidCounts(next.navaidCounts);
        setWaypoints(next.waypoints);
      })
      .catch((reason) => {
        if (!cancelled) setError(reason);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [requestUrls]);

  return {
    airspaces,
    navaids,
    navaidCounts,
    waypoints,
    loading,
    error,
  };
}
