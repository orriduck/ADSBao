import { PanelLeftClose } from "lucide-react";
import AircraftTable from "./AircraftTable";
import FlightRadar24Link from "./FlightRadar24Link";
import SidebarShell from "./SidebarShell";
import {
  SidebarLoadingContent,
  SidebarLoadingHeader,
} from "./SidebarLoadingSkeleton";
import { useOptionalExplorerUi } from "@/components/explorer/ExplorerUiContext";
import {
  formatFlightRouteLabel,
  getFlightRouteAccuracyNotice,
  getFlightRouteAirlineIconUrl,
} from "@/utils/flightRouteDisplay";
import { getAircraftPositionSourceBadge } from "@/features/aviation/sourceDisplayModel";
import { resolveAircraftDisplayModel } from "@/features/aircraft/aircraftTypeDisplayModel";
import {
  formatFlightTelemetryMetric,
  resolveTrackDirectionTranslationKey,
  resolveVerticalState,
  resolveVerticalStateTranslationKey,
} from "@/features/aircraft/tracking/flightTelemetryDisplayModel";
import { useI18n } from "@/features/app-shell/i18n/useI18n";
import { toFiniteNumber } from "@/utils/math";

export default function FlightSidebar({
  callsign = "",
  aircraft = null,
  nearbyAircraft = [],
  nearbyAirports = [],
  focusLat = null,
  focusLon = null,
  selectedAircraftId = "",
  suppressedAircraftDistanceId = "",
  selectedAirportIcao = "",
  onSelectAircraft,
  onSelectAirport,
  showNearbyList = true,
  feedSource = "",
  lastUpdated = null,
  loadingStatus = "",
  onBack,
  onMap = null,
  onClose = null,
  mobileToolbar = null,
  fillAircraftList = true,
  trackingRunStatus = "",
  loading = false,
  telemetryAlternates = {},
  onToggleTelemetryMetric,
}) {
  const { t } = useI18n();
  const displayCallsign =
    (aircraft?.callsign || callsign || "").trim() || "—";
  const flightRadarCallsign = String(aircraft?.callsign || callsign || "")
    .trim()
    .toUpperCase();
  const typeDisplay = resolveAircraftDisplayModel(aircraft || {});
  const route = formatFlightRouteLabel(aircraft?.flightRoute) || "";
  const airlineIconUrl = getFlightRouteAirlineIconUrl(aircraft?.flightRoute);
  const routeAccuracyNotice = getFlightRouteAccuracyNotice(aircraft?.flightRoute);
  const speed = toFiniteNumber(aircraft?.velocity);
  const altitude = toFiniteNumber(aircraft?.altitude);
  const vs = toFiniteNumber(aircraft?.baroRate);
  const track = toFiniteNumber(aircraft?.track);
  const onGround = Boolean(aircraft?.onGround);
  const trackingActive =
    trackingRunStatus === "active" || trackingRunStatus === "lost_signal";
  const positionSourceBadge = getAircraftPositionSourceBadge(
    aircraft?.positionQuality,
  );

  const header = loading ? (
    <SidebarLoadingHeader variant="flight" />
  ) : (
    <>
      <FlightIdentity
        callsign={displayCallsign}
        typeDisplay={typeDisplay}
        registration={aircraft?.registration}
        icao24={aircraft?.icao24}
        route={route}
        airlineIconUrl={airlineIconUrl}
        routeAccuracyNotice={routeAccuracyNotice}
        positionSourceBadge={positionSourceBadge}
        phase={
          onGround
            ? t("aircraft.ground")
            : altitude != null || trackingActive
              ? t("aircraft.airborne")
              : ""
        }
      />
      <FlightTelemetryStrip
        alternateMetrics={telemetryAlternates}
        toggleMetric={onToggleTelemetryMetric}
        speed={speed}
        altitude={altitude}
        vs={vs}
        track={track}
        onGround={onGround}
        footer={
          <FlightRadar24Link
            identifier={flightRadarCallsign}
            subject="aircraft"
            flightAwareHref={
              flightRadarCallsign
                ? `https://www.flightaware.com/live/flight/${encodeURIComponent(flightRadarCallsign)}`
                : ""
            }
            flightRadarHref={
              flightRadarCallsign
                ? `https://www.flightradar24.com/${encodeURIComponent(flightRadarCallsign)}`
                : ""
            }
          />
        }
      />
    </>
  );

  return (
    <SidebarShell
      variant="flight"
      feedSource={feedSource}
      lastUpdated={lastUpdated}
      loadingStatus={loadingStatus}
      onBack={onBack}
      onMap={onMap}
      onClose={onClose}
      header={header}
      mobileToolbar={mobileToolbar}
    >
      {loading ? (
        <SidebarLoadingContent />
      ) : showNearbyList ? (
        <AircraftTable
          aircraft={nearbyAircraft}
          airports={nearbyAirports}
          focusLat={focusLat}
          focusLon={focusLon}
          selectedAircraftId={selectedAircraftId}
          suppressedAircraftDistanceId={suppressedAircraftDistanceId}
          selectedAirportIcao={selectedAirportIcao}
          suppressSelectedAircraftDistance
          onSelectAircraft={onSelectAircraft}
          onSelectAirport={onSelectAirport}
          fill={fillAircraftList}
        />
      ) : null}
    </SidebarShell>
  );
}

function FlightIdentity({
  callsign,
  typeDisplay,
  registration,
  icao24,
  route,
  airlineIconUrl,
  routeAccuracyNotice,
  positionSourceBadge,
  phase,
}) {
  const { t } = useI18n();
  const explorerUi = useOptionalExplorerUi();
  const showDesktopCollapse = Boolean(
    explorerUi && !explorerUi.isMobile && explorerUi.toggleSidebar,
  );
  const hasTypeDisplay =
    typeDisplay?.displayName && typeDisplay.displayName !== "N/A";
  const normalizedCallsign = String(callsign || "").trim().toUpperCase();
  const normalizedRegistration = String(registration || "")
    .trim()
    .toUpperCase();
  const secondary = [
    hasTypeDisplay ? typeDisplay.displayName : typeDisplay?.icaoType,
    normalizedRegistration && normalizedRegistration !== normalizedCallsign
      ? normalizedRegistration
      : "",
    !hasTypeDisplay ? String(icao24 || "").trim().toUpperCase() : "",
  ]
    .filter(Boolean)
    .join(" · ");

  const routeLine = [route, phase, positionSourceBadge].filter(Boolean).join(" · ");

  return (
    <div className="sidebar-compact-header">
      <div className="sidebar-compact-header__top">
        <div className="flex min-w-0 items-center gap-2">
          {airlineIconUrl ? (
            <img
              src={airlineIconUrl}
              alt=""
              className="aircraft-table-airline-logo shrink-0"
              loading="lazy"
              decoding="async"
            />
          ) : null}
          <h1
            className="sidebar-compact-header__title notranslate truncate"
            translate="no"
            title={callsign}
          >
            {callsign}
          </h1>
        </div>
        {showDesktopCollapse ? (
          <button
            type="button"
            className="sidebar-compact-header__collapse"
            onClick={explorerUi.toggleSidebar}
            aria-label={t("map.openDetails")}
            title={t("map.openDetails")}
          >
            <PanelLeftClose size={15} strokeWidth={1.8} aria-hidden="true" />
          </button>
        ) : null}
      </div>
      {routeLine || secondary ? (
        <div
          className="sidebar-compact-header__subtitle truncate"
          title={routeAccuracyNotice || routeLine || secondary || undefined}
        >
          {[routeLine, secondary].filter(Boolean).join(" · ")}
        </div>
      ) : null}
    </div>
  );
}

function FlightTelemetryStrip({
  alternateMetrics,
  toggleMetric,
  speed,
  altitude,
  vs,
  track,
  onGround,
  footer = null,
}) {
  const { t } = useI18n();
  const speedDisplay = formatFlightTelemetryMetric({
    metric: "speed",
    value: speed,
    alternate: alternateMetrics.speed === true,
  });
  const altitudeDisplay = formatFlightTelemetryMetric({
    metric: "altitude",
    value: altitude,
    alternate: alternateMetrics.altitude === true,
  });
  const verticalSpeedDisplay = formatFlightTelemetryMetric({
    metric: "verticalSpeed",
    value: vs,
    alternate: alternateMetrics.verticalSpeed === true,
  });
  const trackDirectionKey = resolveTrackDirectionTranslationKey(track);
  const verticalState = resolveVerticalState(verticalSpeedDisplay?.value);
  const verticalStateLabel = t(resolveVerticalStateTranslationKey(verticalState));
  const vsCue =
    verticalState === "climbing"
      ? "▲"
      : verticalState === "descending"
        ? "▼"
        : "";

  return (
    <div className="sidebar-telemetry-strip">
      <button
        type="button"
        data-active={alternateMetrics.speed === true ? "true" : undefined}
        onClick={() => toggleMetric?.("speed")}
        className="sidebar-telemetry-pill"
        title={t("metrics.speed")}
      >
        <span className="tabular-nums">
          {speedDisplay ? `${speedDisplay.value}${speedDisplay.suffix || ""}` : "—"}
        </span>
      </button>

      <button
        type="button"
        data-active={alternateMetrics.altitude === true ? "true" : undefined}
        onClick={() => toggleMetric?.("altitude")}
        className="sidebar-telemetry-pill"
        title={t("metrics.altitude")}
      >
        <span className="tabular-nums">
          {onGround
            ? t("aircraft.gnd")
            : altitudeDisplay
              ? `${altitudeDisplay.value}${altitudeDisplay.suffix || ""}`
              : "—"}
        </span>
      </button>

      <button
        type="button"
        data-active={alternateMetrics.verticalSpeed === true ? "true" : undefined}
        onClick={() => toggleMetric?.("verticalSpeed")}
        aria-label={
          verticalSpeedDisplay == null
            ? t("metrics.verticalSpeed")
            : `${t("metrics.verticalSpeed")}, ${Math.abs(verticalSpeedDisplay.value)} ${verticalSpeedDisplay.suffix}, ${verticalStateLabel}`
        }
        className="sidebar-telemetry-pill"
      >
        <span className="tabular-nums">
          {verticalSpeedDisplay
            ? `${vsCue}${Math.abs(verticalSpeedDisplay.value)}${verticalSpeedDisplay.suffix || ""}`
            : "—"}
        </span>
      </button>

      <button
        type="button"
        data-active={alternateMetrics.track === true ? "true" : undefined}
        onClick={() => toggleMetric?.("track")}
        className="sidebar-telemetry-pill"
        title={t("metrics.track")}
      >
        <span className="tabular-nums">
          {alternateMetrics.track === true && trackDirectionKey
            ? t(trackDirectionKey)
            : track == null
              ? "—"
              : `${Math.round(track)}°`}
        </span>
      </button>

      {footer ? <div className="ml-auto flex items-center">{footer}</div> : null}
    </div>
  );
}
