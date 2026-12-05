import { useEffect, useState } from "react";
import MapSourceStatusDisplay from "@/components/map/MapSourceStatusDisplay";
import { useI18n } from "@/features/app-shell/i18n/useI18n";
import {
  buildMapSourceStatusDisplay,
  resolveFeedAge,
} from "@/features/aviation/sourceDisplayModel";

const FEED_AGE_LABEL_KEYS = {
  seconds: "app.feedAgeSeconds",
  minutes: "app.feedAgeMinutes",
  hours: "app.feedAgeHours",
} as const;

export default function MobileMapSourceStatus({
  feedSource = "",
  feedStatus = "live",
  lastUpdated = null,
  loadingStatus = "",
  realtimeStatus = "",
  statusLines = [],
  wakeLockActive = false,
}) {
  const { t } = useI18n();
  const status = buildMapSourceStatusDisplay({
    feedSource,
    feedStatus,
    cachedLabel: t("app.feedCached"),
    liveLabel: t("app.feedLive"),
  });
  const updatedAtMs = lastUpdated ? lastUpdated.getTime() : Number.NaN;
  const nowMs = useSecondClock(Number.isFinite(updatedAtMs));
  const age = resolveFeedAge(updatedAtMs, nowMs);
  const updatedLabel = age
    ? t(FEED_AGE_LABEL_KEYS[age.unit], { count: age.value })
    : "";

  return (
    <MapSourceStatusDisplay
      feedSource={status.feedSource}
      feedSourceHref={status.feedSourceHref}
      feedStatus={feedStatus}
      cachedLabel={status.cachedLabel}
      updatedLabel={updatedLabel}
      updatedTitle={formatUpdated(lastUpdated)}
      updatedAnimationKey={age ? String(updatedAtMs) : ""}
      loadingStatus={loadingStatus}
      realtimeStatus={realtimeStatus}
      statusLines={statusLines}
      placement="map-corner"
      wakeLockActive={wakeLockActive}
    />
  );
}

function useSecondClock(enabled: boolean) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!enabled) return undefined;
    setNowMs(Date.now());
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [enabled]);

  return nowMs;
}

function formatUpdated(date) {
  if (!date) return "";
  return date.toLocaleTimeString([], {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}
