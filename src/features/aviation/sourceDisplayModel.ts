function normalizeKey(value: unknown) {
  return String(value || "").trim().toLowerCase();
}

export function resolveFlightPositionSource(quality: Record<string, any> = {}) {
  const kind = normalizeKey(quality?.kind);
  const explicit = normalizeKey(quality?.flight_position_source);
  if (explicit === "adsc") return "adsc";
  if (explicit === "mlat" || kind === "mlat") return "mlat";
  if (
    quality?.isEstimated === true ||
    explicit === "estimated" ||
    ["estimated", "predicted", "interpolated", "stale"].includes(kind)
  ) {
    return "estimated";
  }
  return quality?.source || explicit ? "adsb" : "";
}

export function getAircraftPositionSourceBadge(quality: Record<string, any> = {}) {
  const source = resolveFlightPositionSource(quality);
  const kind = normalizeKey(quality?.kind);
  if (source === "adsc" && kind === "oceanic") return "ADS-C · oceanic";
  if (source === "mlat") return "MLAT";
  if (kind === "stale") return "Stale";
  if (source === "estimated") return "Estimated";
  return source === "adsb" ? "ads-b" : "";
}

export function buildMapSourceStatusDisplay({
  feedSource = "",
  feedStatus = "live",
  cachedLabel = "Cached",
  liveLabel = "Live feed",
}: Record<string, any> = {}) {
  const isGenericLive = normalizeKey(feedSource) === "live";
  const source = isGenericLive
    ? liveLabel
    : formatAircraftFeedProvider(feedSource);
  if (!source) return { feedSource: "", feedSourceHref: "", cachedLabel: "" };
  return {
    feedSource: source,
    feedSourceHref: isGenericLive ? "" : getAircraftFeedProviderHref(feedSource),
    cachedLabel: feedStatus === "infer" ? cachedLabel : "",
  };
}

export type FeedAge = { unit: "seconds" | "minutes" | "hours"; value: number };

export function resolveFeedAge(updatedAtMs: number, nowMs: number): FeedAge | null {
  if (!Number.isFinite(updatedAtMs) || !Number.isFinite(nowMs)) return null;
  const seconds = Math.max(0, Math.floor((nowMs - updatedAtMs) / 1000));
  if (seconds < 60) return { unit: "seconds", value: seconds };
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return { unit: "minutes", value: minutes };
  return { unit: "hours", value: Math.floor(minutes / 60) };
}

export function getAircraftFeedProviderHref(value: unknown) {
  switch (normalizeKey(value)) {
    case "adsb.lol":
      return "https://www.adsb.lol/";
    case "adsb.fi":
      return "https://adsb.fi/";
    case "flyitalyadsb":
      return "https://flyitalyadsb.com/";
    case "opensky":
      return "https://opensky-network.org/";
    case "fr24":
    case "flightradar24":
      return "https://www.flightradar24.com/";
    default:
      return "";
  }
}

export function formatAircraftFeedProvider(value: unknown) {
  switch (normalizeKey(value)) {
    case "adsb.lol":
      return "adsb.lol";
    case "adsb.fi":
      return "adsb.fi";
    case "flyitalyadsb":
      return "FlyItalyADSB (CC BY-SA 4.0)";
    case "opensky":
      return "OpenSky Network";
    case "fr24":
    case "flightradar24":
      return "Flightradar24";
    default:
      return "";
  }
}
