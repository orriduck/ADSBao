import { PanelLeftClose, X } from "lucide-react";
import { Glass } from "glisse";
import GlassLens from "@/components/ui/glass-lens/GlassLens";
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
import AnimatedNumber from "@/components/ui/AnimatedNumber";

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
  surface = "islands",
}: Record<string, any>) {
  const { t, locale } = useI18n();
  const isZh = locale.startsWith("zh");
  const isSheetSurface = surface === "sheet";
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

  const flightIdentityNode = (
    <FlightIdentity
      callsign={displayCallsign}
      typeDisplay={typeDisplay}
      registration={aircraft?.registration}
      icao24={aircraft?.icao24}
      route={route}
      airlineIconUrl={airlineIconUrl}
      routeAccuracyNotice={routeAccuracyNotice}
      positionSourceBadge={positionSourceBadge}
      onClose={onClose}
      phase={
        onGround
          ? t("aircraft.ground")
          : altitude != null || trackingActive
            ? t("aircraft.airborne")
            : ""
      }
    />
  );

  const flightTelemetryNode = (
    <FlightTelemetryStrip
      alternateMetrics={telemetryAlternates}
      toggleMetric={onToggleTelemetryMetric}
      speed={speed}
      altitude={altitude}
      vs={vs}
      track={track}
      onGround={onGround}
      footer={
        flightRadarCallsign ? (
          <FlightRadar24Link
            identifier={flightRadarCallsign}
            subject="aircraft"
            flightAwareHref={`https://www.flightaware.com/live/flight/${encodeURIComponent(flightRadarCallsign)}`}
            flightRadarHref={`https://www.flightradar24.com/${encodeURIComponent(flightRadarCallsign)}`}
          />
        ) : null
      }
    />
  );

  const nearbyCount = Array.isArray(nearbyAircraft) ? nearbyAircraft.length : 0;

  const header = loading ? (
    <SidebarLoadingHeader variant="flight" surface={surface} />
  ) : isSheetSurface ? (
    <div className="mobile-sheet-compact-header pointer-events-auto">
      <div className="mobile-sheet-tabs glass-lens-host" role="tablist">
        <GlassLens activeKey="nearby" layoutKey={String(nearbyCount)} />
        <button
          type="button"
          role="tab"
          aria-selected="true"
          data-active="true"
          className="mobile-sheet-tab"
        >
          {isZh ? `邻近飞机 (${nearbyCount})` : `Nearby (${nearbyCount})`}
        </button>
      </div>
    </div>
  ) : (
    <Glass
      variant="regular"
      className="floating-island sidebar-header-island pointer-events-auto"
    >
      {flightIdentityNode}
      {flightTelemetryNode}
    </Glass>
  );

  return (
    <SidebarShell
      variant="flight"
      surface={surface}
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
        <SidebarLoadingContent surface={surface} />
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
          surface={surface}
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
  onClose = null,
}: Record<string, any>) {
  const { t } = useI18n();
  const explorerUi = useOptionalExplorerUi();
  const closeAction =
    onClose ||
    (explorerUi && !explorerUi.isMobile ? explorerUi.toggleSidebar : null);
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
        <div className="flex min-w-0 flex-1 items-baseline gap-2">
          {airlineIconUrl ? (
            <img
              src={airlineIconUrl}
              alt=""
              className="aircraft-table-airline-logo shrink-0 self-center"
              loading="lazy"
              decoding="async"
            />
          ) : null}
          <h1
            className="sidebar-compact-header__title notranslate shrink-0"
            translate="no"
            title={callsign}
          >
            {callsign}
          </h1>
          {route ? (
            <span
              className="sidebar-compact-header__inline-name notranslate min-w-0 flex-1 truncate"
              translate="no"
              title={routeAccuracyNotice || route}
            >
              {route}
            </span>
          ) : null}
        </div>
        {closeAction ? (
          <button
            type="button"
            className="sidebar-compact-header__collapse"
            onClick={closeAction}
            aria-label={onClose ? t("ui.close") : t("map.openDetails")}
            title={onClose ? t("ui.close") : t("map.openDetails")}
          >
            {onClose ? (
              <X size={16} strokeWidth={2} aria-hidden="true" />
            ) : (
              <PanelLeftClose size={16} strokeWidth={1.9} aria-hidden="true" />
            )}
          </button>
        ) : null}
      </div>
      {secondary || (!route && routeLine) ? (
        <div
          className="sidebar-compact-header__subtitle truncate"
          title={secondary || routeLine || undefined}
        >
          {[secondary, !route ? routeLine : phase].filter(Boolean).join(" · ")}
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
        data-primary="true"
        data-active={alternateMetrics.speed === true ? "true" : undefined}
        onClick={() => toggleMetric?.("speed")}
        className="sidebar-telemetry-pill sidebar-telemetry-pill--primary"
        title={t("metrics.speed")}
      >
        <span className="sidebar-telemetry-pill__label">{t("metrics.speed")}</span>
        <span className="sidebar-telemetry-pill__value tabular-nums">
          <AnimatedNumber value={speedDisplay ? `${speedDisplay.value}${speedDisplay.suffix || ""}` : "—"} />
        </span>
      </button>

      <button
        type="button"
        data-active={alternateMetrics.altitude === true ? "true" : undefined}
        onClick={() => toggleMetric?.("altitude")}
        className="sidebar-telemetry-pill"
        title={t("metrics.altitude")}
      >
        <span className="sidebar-telemetry-pill__label">{t("metrics.altitude")}</span>
        <span className="sidebar-telemetry-pill__value tabular-nums">
          <AnimatedNumber
            value={
              onGround
                ? t("aircraft.gnd")
                : altitudeDisplay
                  ? `${altitudeDisplay.value}${altitudeDisplay.suffix || ""}`
                  : "—"
            }
          />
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
        <span className="sidebar-telemetry-pill__label">{t("metrics.verticalSpeed")}</span>
        <span className="sidebar-telemetry-pill__value tabular-nums">
          <AnimatedNumber
            value={
              verticalSpeedDisplay
                ? `${vsCue}${Math.abs(verticalSpeedDisplay.value)}${verticalSpeedDisplay.suffix || ""}`
                : "—"
            }
          />
        </span>
      </button>

      <button
        type="button"
        data-active={alternateMetrics.track === true ? "true" : undefined}
        onClick={() => toggleMetric?.("track")}
        className="sidebar-telemetry-pill"
        title={t("metrics.track")}
      >
        <span className="sidebar-telemetry-pill__label">{t("metrics.track")}</span>
        <span className="sidebar-telemetry-pill__value tabular-nums">
          <AnimatedNumber
            value={
              alternateMetrics.track === true && trackDirectionKey
                ? t(trackDirectionKey)
                : track == null
                  ? "—"
                  : `${Math.round(track)}°`
            }
          />
        </span>
      </button>

      {footer}
    </div>
  );
}
