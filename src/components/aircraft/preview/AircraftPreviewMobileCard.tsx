import { useState } from "react";
import AnimatedNumber from "@/components/ui/AnimatedNumber";
import { Plane } from "lucide-react";
import { cn } from "@/lib/utils";
import { toFiniteNumber } from "@/utils/math";
import { getFlightRouteEndpoints } from "@/utils/flightRouteDisplay";
import { useCrossfadeCycle } from "@/components/effects/useCrossfadeCycle";
import { useRouteEndpointPlaces } from "@/hooks/useRouteEndpointPlaces";
import { useI18n } from "@/hooks/useI18n";
import { useUnitPreferences } from "@/providers/UnitPreferencesProvider";
import { getAircraftPreviewTypeDisplay } from "@/models/aircraft/aircraftPreviewTypeModel";
import { formatAltitude } from "@/utils/units";
import { resolveDisplayAltitude } from "@/models/aircraft/barometricAltitudeModel";
import type { AsyncStatusState } from "@/hooks/useAsyncStatus";
import { MobilePreviewIdentityBand } from "./previewCardChrome";

type AircraftPreviewMobileCardProps = {
  aircraft?: Record<string, any> | null;
  photo?: { src?: string | null } | null;
  traceStatusState?: AsyncStatusState | null;
  altimInHg?: number | null;
};

// Compact touch aircraft sign: on phones the thumbnail anchors the whole
// callsign/route group from the left, while telemetry/actions span the card.
// Desktop supplies a full-width photo above this sign instead.
export default function AircraftPreviewMobileCard({
  aircraft,
  photo,
  traceStatusState = null,
  altimInHg = null,
}: AircraftPreviewMobileCardProps) {
  const { t } = useI18n();
  const { preferences: units } = useUnitPreferences();
  const [failedPhotoSrc, setFailedPhotoSrc] = useState("");
  const [loadedPhotoSrc, setLoadedPhotoSrc] = useState("");
  const photoSrc = photo?.src || "";
  const showPhoto = Boolean(photoSrc) && photoSrc !== failedPhotoSrc;
  const photoReady = showPhoto && loadedPhotoSrc === photoSrc;
  const callsign =
    (aircraft?.callsign || "").trim() || aircraft?.icao24?.toUpperCase() || "—";
  const typeDisplay = getAircraftPreviewTypeDisplay(aircraft);
  const typeLabel = [typeDisplay.primary, typeDisplay.category]
    .filter(Boolean)
    .join(" / ");
  const { origin, destination } = getFlightRouteEndpoints(aircraft?.flightRoute);
  const places = useRouteEndpointPlaces(aircraft?.flightRoute);
  const hasPlaces = Boolean(places.origin && places.destination);
  const { face, fadeClass, style } = useCrossfadeCycle({ enabled: hasPlaces });
  const showPlaces = hasPlaces && face === 1;
  const originLabel = showPlaces ? places.origin : origin;
  const destinationLabel = showPlaces ? places.destination : destination;

  const speed = toFiniteNumber(aircraft?.velocity);
  const resolvedAltitude = resolveDisplayAltitude(aircraft, altimInHg);
  const vs = toFiniteNumber(aircraft?.baroRate);
  const onGround = Boolean(aircraft?.onGround);
  const altDisplay =
    resolvedAltitude.altitudeFt == null
      ? null
      : formatAltitude(resolvedAltitude.altitudeFt, units.altitude, {
          kind: "cruise",
        });
  const vsArrow = vs == null || vs === 0 ? "" : vs > 0 ? "↑" : "↓";

  return (
    <div className="mobile-preview-sign">
      <MobilePreviewIdentityBand icon={<Plane />}>
        <div className="flex min-w-0 items-center">
          <div
            className="mobile-preview-photo-slot"
            data-visible={photoReady ? "true" : "false"}
            aria-hidden={!photoReady || undefined}
          >
            {showPhoto ? (
              <img
                src={photoSrc}
                alt=""
                draggable="false"
                className="mobile-preview-photo media-photo-color size-11 flex-none object-cover"
                onLoad={() => setLoadedPhotoSrc(photoSrc)}
                onError={() => setFailedPhotoSrc(photoSrc)}
              />
            ) : null}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-baseline gap-2">
              <span
                className="notranslate inline-flex min-w-0 items-center gap-1.5 truncate font-mono text-[19px] leading-none text-atc-text"
                translate="no"
                title={callsign}
              >
                {callsign}
                <TraceStatusDot
                  state={traceStatusState}
                  labels={{
                    pending: t("preview.loadingTrace"),
                    success: t("preview.loadedTrace"),
                    error: t("preview.traceLoadError"),
                  }}
                />
              </span>
              {typeLabel ? (
                <span
                  className="notranslate flex-none whitespace-nowrap font-mono text-[12px] tracking-[0.04em] text-atc-dim"
                  translate="no"
                >
                  {typeLabel}
                </span>
              ) : null}
            </div>
            <div className="mt-[5px] flex min-w-0 items-center gap-1.5 font-mono text-[11.5px] tracking-[0.04em] text-atc-dim">
              <span className={cn("min-w-0", origin && destination ? "truncate" : "whitespace-normal leading-snug")}>
                {origin && destination ? (
                  <span
                    className={`notranslate inline-flex min-w-0 items-center gap-1.5 ${fadeClass}`}
                    translate="no"
                    style={style}
                  >
                    {originLabel}
                    <span aria-hidden="true" className="text-atc-dim">
                      →
                    </span>
                    {destinationLabel}
                  </span>
                ) : (
                  <span className="italic text-atc-faint">
                    {aircraft?.flightRouteLookupStatus === "pending"
                      ? t("aircraft.loadingRoute")
                      : aircraft?.flightRouteLookupStatus === "retrying"
                        ? t("aircraft.retryingRoute")
                        : aircraft?.flightRouteLookupStatus === "unavailable"
                          ? t("aircraft.routeUnavailable")
                          : t("aircraft.noRoute")}
                  </span>
                )}
              </span>
              <RouteStatusDot status={aircraft?.flightRouteLookupStatus} />
            </div>
          </div>
        </div>
      </MobilePreviewIdentityBand>

      <div className="mobile-preview-meta-line flex flex-wrap items-baseline gap-x-[7px] gap-y-1 font-mono text-[13px] tabular-nums text-atc-text">
        <Metric value={speed != null ? Math.round(speed).toLocaleString() : "—"} unit="kt" />
        <Separator />
        {onGround ? (
          <span className="tabular-nums">{t("aircraft.gnd")}</span>
        ) : (
          <Metric
            prefix={altDisplay?.prefix}
            value={altDisplay ? altDisplay.value.toLocaleString() : "—"}
            superscript={resolvedAltitude.uncorrectedBaro ? "*" : undefined}
            unit={altDisplay?.unit ?? "ft"}
          />
        )}
        {vs != null ? (
          <>
            <Separator />
            <span className="inline-flex items-baseline gap-[3px] tabular-nums text-atc-text">
              {vsArrow ? <span aria-hidden="true">{vsArrow}</span> : null}
              <Metric value={Math.abs(Math.round(vs)).toLocaleString()} unit="fpm" />
            </span>
          </>
        ) : null}
      </div>
      {resolvedAltitude.uncorrectedBaro ? (
        <p className="mx-3 mt-1 px-1.5 text-[10px] leading-snug text-atc-faint">
          * {t("aircraft.uncorrectedAltitudeNote")}
        </p>
      ) : null}
    </div>
  );
}

function Separator() {
  return (
    <span aria-hidden="true" className="text-atc-faint">
      ·
    </span>
  );
}

function Metric({
  value,
  unit,
  prefix,
  superscript,
}: {
  value: string;
  unit?: string;
  prefix?: string;
  superscript?: string;
}) {
  return (
    <span className="inline-flex items-baseline gap-[2px] tabular-nums">
      {prefix ? (
        <span className="notranslate text-atc-dim" translate="no">
          {prefix}
        </span>
      ) : null}
      <span className="inline-flex items-baseline">
        <AnimatedNumber value={value} />
        {superscript ? (
          <sup className="ml-[0.5px] text-[0.68em] leading-none text-atc-faint">
            {superscript}
          </sup>
        ) : null}
      </span>
      {unit ? (
        <span translate="no" className="notranslate text-[9px] text-atc-faint">
          {unit}
        </span>
      ) : null}
    </span>
  );
}

function TraceStatusDot({
  state,
  labels,
}: {
  state: AsyncStatusState | null;
  labels: { pending: string; success: string; error: string };
}) {
  if (!state || state.phase === "idle") return null;

  const isErrorStatus = state.statusCode != null && state.statusCode >= 400;
  const tone =
    state.hasError || isErrorStatus
      ? "error"
      : state.phase === "pending"
        ? "loading"
        : "success";
  const label =
    tone === "loading"
      ? labels.pending
      : tone === "error"
        ? labels.error
        : labels.success;

  return <PreviewAsyncStatusDot kind="trace" tone={tone} label={label} fading={state.phase === "fading"} />;
}

function RouteStatusDot({ status }: { status?: string }) {
  const { t } = useI18n();
  if (status !== "pending" && status !== "retrying" && status !== "unavailable") {
    return null;
  }
  const error = status === "unavailable";
  const label = error
    ? t("aircraft.routeUnavailable")
    : status === "retrying"
      ? t("aircraft.retryingRoute")
      : t("aircraft.loadingRoute");
  return (
    <PreviewAsyncStatusDot
      kind="route"
      tone={error ? "error" : "loading"}
      label={label}
    />
  );
}

function PreviewAsyncStatusDot({
  kind,
  tone,
  label,
  fading = false,
}: {
  kind: "route" | "trace";
  tone: "loading" | "success" | "error";
  label: string;
  fading?: boolean;
}) {
  return (
    <span
      className={cn(
        "preview-async-status-dot",
        tone === "loading" && "preview-async-status-dot--loading",
        tone === "success" && "preview-async-status-dot--success",
        tone === "error" && "preview-async-status-dot--error",
        fading && "preview-async-status-dot--fading",
      )}
      data-indicator={kind}
      data-status={tone}
      aria-label={label}
      role="status"
      title={label}
    />
  );
}
