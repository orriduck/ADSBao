import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { Camera, ExternalLink, RadioTower, Search, X } from "lucide-react";
import { Glass } from "glisse";
import AnimatedNumber from "@/components/ui/AnimatedNumber";
import AircraftTable from "./AircraftTable";
import AirportIdentity from "./AirportIdentity";
import FlightRadar24Link from "./FlightRadar24Link";
import SidebarShell from "./SidebarShell";
import SidebarViewSwitch from "./SidebarViewSwitch";
import {
  SidebarLoadingContent,
  SidebarLoadingHeader,
} from "./SidebarLoadingSkeleton";
import WeatherBriefingStack from "./WeatherBriefingStack";
import AirportTimeStatusBar from "./AirportTimePanel";
import { useI18n } from "@/features/app-shell/i18n/useI18n";
import { useHorizontalScrollFade } from "@/hooks/useHorizontalScrollFade";
import { useLocalWeather } from "@/hooks/useLocalWeather";
import { useStablePlaceWeatherCoords } from "@/hooks/useStablePlaceWeatherCoords";

export default function AirportSidebar({
  icao = "",
  iata = "",
  name = "",
  localizedName = "",
  city = "",
  country = "",
  lat = 0,
  lon = 0,
  placeLat = null,
  placeLon = null,
  metar = null,
  metarRaw = "",
  metarLoading = false,
  aircraft = [],
  airports = [],
  frequencies = [],
  candidateWatchingSpots = [],
  selectedCandidateWatchingSpotId = "",
  focusLat = null,
  focusLon = null,
  selectedAircraftId = "",
  selectedAirportIcao = "",
  lastUpdated = null,
  feedStatus = "live",
  feedSource = "",
  loadingStatus = "",
  aircraftLoading = false,
  // When true the explorer is centered on the user (not an airport).
  // The identity hero swaps to a "Your location" header and the
  // metric cards collapse to weather + nearby traffic.
  nearMe = false,
  nearMeSelfSpeedMps = null,
  nearMeSelfAltitudeMeters = null,
  nearMeSelfHeadingDeg = null,
  nearMeRefresh,
  onSelectAircraft,
  onSelectAirport,
  onSelectCandidateWatchingSpot,
  onOpenSpotting,
  onBack,
  onMap = null,
  onClose = null,
  mobileToolbar = null,
  fillAircraftList = true,
  loading = false,
  surface = "islands",
  compactLandscape = false,
}: Record<string, any>) {
  const { t, locale } = useI18n();
  const [activeView, setActiveView] = useState("traffic");
  const [landscapeSearchOpen, setLandscapeSearchOpen] = useState(false);
  const isSheetSurface = surface === "sheet";
  const isCompactSurface = isSheetSurface || Boolean(compactLandscape);
  const effectiveSurface = isCompactSurface ? "sheet" : surface;
  const atcFrequencies = Array.isArray(frequencies) ? frequencies : [];
  const spottingSpots = Array.isArray(candidateWatchingSpots)
    ? candidateWatchingSpots
    : [];
  const { ref: mobileTabsFadeRef, fadeProps: mobileTabsFadeProps } =
    useHorizontalScrollFade(
      `${isCompactSurface}:${nearMe}:${aircraft.length}:${spottingSpots.length}:${locale}`,
    );
  const mobileTabsElRef = useRef<HTMLDivElement | null>(null);
  const mobileTabsRef = useCallback(
    (node: HTMLDivElement | null) => {
      mobileTabsElRef.current = node;
      mobileTabsFadeRef(node);
    },
    [mobileTabsFadeRef],
  );
  const [tabIndicator, setTabIndicator] = useState<{
    left: number;
    width: number;
    ready: boolean;
  }>({ left: 0, width: 0, ready: false });

  useLayoutEffect(() => {
    if (!isCompactSurface) return;
    const container = mobileTabsElRef.current;
    if (!container) return;
    const measure = () => {
      const activeButton = container.querySelector<HTMLElement>(
        '[role="tab"][data-active="true"]',
      );
      if (!activeButton) return;
      const nextLeft = activeButton.offsetLeft;
      const nextWidth = activeButton.offsetWidth;
      setTabIndicator((prev) =>
        prev.left === nextLeft && prev.width === nextWidth && prev.ready
          ? prev
          : { left: nextLeft, width: nextWidth, ready: true },
      );
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    return () => observer.disconnect();
  }, [
    isCompactSurface,
    activeView,
    nearMe,
    aircraft.length,
    spottingSpots.length,
    locale,
  ]);
  const weatherFocusLat = nearMe ? placeLat ?? lat : lat;
  const weatherFocusLon = nearMe ? placeLon ?? lon : lon;
  const stableWeatherCoords = useStablePlaceWeatherCoords(
    weatherFocusLat,
    weatherFocusLon,
    { enabled: nearMe, language: locale },
  );
  const localWeatherCoords = nearMe
    ? stableWeatherCoords
    : { lat: weatherFocusLat, lon: weatherFocusLon };
  const { weather: localWeather, loading: localWeatherLoading } = useLocalWeather(
    localWeatherCoords.lat,
    localWeatherCoords.lon,
  );
  const flightRadarIcao = String(icao || "").trim().toLowerCase();
  // Here has no airport ICAO, and therefore no provider link. Do not pass an
  // empty React element as a footer: SidebarViewSwitch uses footer presence to
  // select its joined-card layout, which would otherwise add an unnecessary
  // clipping wrapper around Here's metrics.
  const flightRadarFooter = flightRadarIcao ? (
    <FlightRadar24Link
      identifier={flightRadarIcao.toUpperCase()}
      subject="airport"
      flightAwareHref={`https://www.flightaware.com/live/airport/${encodeURIComponent(flightRadarIcao.toUpperCase())}`}
      flightRadarHref={`https://www.flightradar24.com/airport/${encodeURIComponent(flightRadarIcao)}`}
    />
  ) : null;

  const handleSpottingView = () => {
    const previousView = activeView;
    setActiveView("spotting");
    onOpenSpotting?.(previousView);
  };

  const headerBody = (
    <>
      <AirportIdentity
        icao={icao}
        iata={iata}
        name={name}
        localizedName={localizedName}
        city={city}
        country={country}
        lat={lat}
        lon={lon}
        placeLat={placeLat}
        placeLon={placeLon}
        nearMe={nearMe}
        nearMeRefresh={nearMeRefresh}
        onClose={onClose}
      />
      <SidebarViewSwitch
        activeView={activeView}
        onViewChange={setActiveView}
        metar={metar}
        metarLoading={metarLoading}
        localWeather={localWeather}
        localWeatherLoading={localWeatherLoading}
        aircraft={aircraft}
        nearbyAirportCount={airports.length}
        frequencies={atcFrequencies}
        candidateSpotCount={spottingSpots.length}
        onOpenSpotting={handleSpottingView}
        nearMe={nearMe}
        nearMeSelfSpeedMps={nearMeSelfSpeedMps}
        nearMeSelfAltitudeMeters={nearMeSelfAltitudeMeters}
        nearMeSelfHeadingDeg={nearMeSelfHeadingDeg}
        footer={flightRadarFooter}
      />
    </>
  );

  const isZh = locale.startsWith("zh");
  const mobileSheetTabs = nearMe
    ? [
        { id: "traffic", label: isZh ? `航班 (${aircraft.length})` : `Flights (${aircraft.length})` },
        { id: "weather", label: isZh ? "天气" : "Weather" },
        ...(spottingSpots.length > 0
          ? [{ id: "spotting", label: isZh ? "机位" : "Spots" }]
          : []),
      ]
    : [
        { id: "traffic", label: isZh ? `航班 (${aircraft.length})` : `Flights (${aircraft.length})` },
        { id: "weather", label: isZh ? "天气" : "Weather" },
        { id: "flightRules", label: "METAR" },
        { id: "atc", label: "ATC" },
        { id: "spotting", label: isZh ? "机位" : "Spots" },
      ];

  const timeStatusBar = !nearMe ? (
    <AirportTimeStatusBar
      airportTimeZone={localWeather?.timezone || ""}
      loading={localWeatherLoading}
    />
  ) : null;

  const compactHeader = (
    <div className="mobile-sheet-header-stack pointer-events-auto">
      {!compactLandscape ? timeStatusBar : null}
      <div className="mobile-sheet-compact-header">
        <div
          ref={mobileTabsRef}
          className="mobile-sheet-tabs scroll-x-fade"
          role="tablist"
          {...mobileTabsFadeProps}
        >
          {tabIndicator.width > 0 ? (
            <span
              aria-hidden="true"
              className="mobile-sheet-tabs__indicator"
              data-ready={tabIndicator.ready ? "true" : undefined}
              style={{
                width: `${tabIndicator.width}px`,
                transform: `translate3d(${tabIndicator.left}px, 0, 0)`,
              }}
            />
          ) : null}
          {mobileSheetTabs.map((tab) => {
            const active = activeView === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-active={active ? "true" : undefined}
                className="mobile-sheet-tab"
                onClick={(event) => {
                  event.currentTarget.scrollIntoView({
                    behavior: "smooth",
                    inline: "nearest",
                    block: "nearest",
                  });
                  if (tab.id === "spotting") {
                    handleSpottingView();
                  } else {
                    setActiveView(tab.id);
                  }
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
        {compactLandscape && activeView === "traffic" ? (
          <button
            type="button"
            className="mobile-sheet-compact-close"
            data-active={landscapeSearchOpen ? "true" : undefined}
            aria-expanded={landscapeSearchOpen}
            aria-label={t("sidebar.searchAria")}
            title={t("sidebar.searchAria")}
            onClick={() => setLandscapeSearchOpen((open) => !open)}
          >
            <Search size={15} strokeWidth={2.2} aria-hidden="true" />
          </button>
        ) : null}
        {compactLandscape && onClose ? (
          <button
            type="button"
            className="mobile-sheet-compact-close"
            aria-label={t("app.close")}
            onClick={onClose}
          >
            <X size={16} strokeWidth={2.2} aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </div>
  );

  const header = loading ? (
    <SidebarLoadingHeader variant="airport" surface={effectiveSurface} />
  ) : isCompactSurface ? (
    compactHeader
  ) : (
    <div className="sidebar-header-deck pointer-events-auto">
      {timeStatusBar}
      <Glass
        variant="regular"
        className="floating-island sidebar-header-island"
      >
        {headerBody}
      </Glass>
    </div>
  );

  const renderSecondaryContainer = (node: React.ReactNode) =>
    isCompactSurface ? (
      <div className="mobile-sheet-secondary-scroll pointer-events-auto">
        {node}
      </div>
    ) : (
      <Glass
        variant="regular"
        className="floating-island floating-island--secondary pointer-events-auto"
      >
        <div className="floating-island__scroll">{node}</div>
      </Glass>
    );

  const activeViewContent =
    activeView === "weather" || activeView === "flightRules" ? (
      renderSecondaryContainer(
        <WeatherBriefingStack
          metar={metar}
          metarRaw={metarRaw}
          metarLoading={metarLoading}
          localWeather={localWeather}
          localWeatherLoading={localWeatherLoading}
          view={activeView === "weather" ? "local" : "metar"}
        />,
      )
    ) : activeView === "atc" ? (
      renderSecondaryContainer(
        <AtcFrequencyPanel icao={icao} frequencies={atcFrequencies} />,
      )
    ) : activeView === "spotting" ? (
      renderSecondaryContainer(
        <SpottingPanel
          spots={spottingSpots}
          selectedSpotId={selectedCandidateWatchingSpotId}
          onSelectSpot={onSelectCandidateWatchingSpot}
          t={t}
        />,
      )
    ) : (
      <AircraftTable
        aircraft={aircraft}
        airports={airports}
        focusLat={focusLat}
        focusLon={focusLon}
        selectedAircraftId={selectedAircraftId}
        selectedAirportIcao={selectedAirportIcao}
        movementFilter="all"
        onSelectAircraft={onSelectAircraft}
        onSelectAirport={onSelectAirport}
        fill={fillAircraftList}
        aircraftLoading={aircraftLoading}
        surface={effectiveSurface}
        hideSearch={Boolean(compactLandscape) && !landscapeSearchOpen}
      />
    );

  const sidebarContent = (
    <SidebarShell
      variant="airport"
      surface={effectiveSurface}
      feedStatus={feedStatus}
      feedSource={feedSource}
      lastUpdated={lastUpdated}
      loadingStatus={loadingStatus}
      onBack={onBack}
      onMap={onMap}
      onClose={onClose}
      header={header}
      mobileToolbar={mobileToolbar}
    >
      <div
        key={activeView}
        className={
          isCompactSurface
            ? "airport-sidebar-content app-panel-transition flex min-h-0 flex-1 flex-col"
            : "airport-sidebar-content app-panel-transition floating-islands-stack"
        }
      >
        {loading ? (
          <SidebarLoadingContent surface={effectiveSurface} />
        ) : (
          activeViewContent
        )}
      </div>
    </SidebarShell>
  );

  if (compactLandscape) {
    return (
      <div className="sidebar-landscape-deck pointer-events-auto flex h-full min-h-0 flex-col">
        {!loading ? timeStatusBar : null}
        <Glass
          variant="regular"
          className="floating-island sidebar-landscape-card min-h-0 flex-1"
        >
          {sidebarContent}
        </Glass>
      </div>
    );
  }

  return sidebarContent;
}

// Frequencies are inherently a table: role on the left, the channel in mono
// on the right. Ordered by the operational flow a pilot follows on the ground
// and into the air (ATIS → Clearance → Ground → Tower → Approach → Departure).
// The role is inferred from the callsign/description (the raw `type` field is
// not a reliable canonical key across data sources).
const ATC_ROLE_ORDER = [
  "ATIS",
  "Clearance",
  "Ground",
  "Tower",
  "Approach",
  "Departure",
  "CTAF",
  "UNICOM",
  "Gate",
];

const atcRoleRank = (role: string) => {
  const index = ATC_ROLE_ORDER.indexOf(role);
  return index === -1 ? ATC_ROLE_ORDER.length : index;
};

const atcRoleOf = (frequency) =>
  inferFrequencyType(frequency.description) ||
  inferFrequencyType(frequency.callsign) ||
  inferFrequencyType(String(frequency.type || "")) ||
  "";

function AtcFrequencyPanel({ icao = "", frequencies = [] }) {
  const { t } = useI18n();
  const normalizedIcao = String(icao || "").trim().toUpperCase();
  const liveAtcHref = `https://www.liveatc.net/search/?icao=${encodeURIComponent(
    normalizedIcao,
  )}`;
  const rows = [...frequencies]
    .map((frequency) => {
      const frequencyMhz = frequency.frequencyMHz ?? frequency.frequencyMhz;
      const inferredRole = atcRoleOf(frequency);
      const role =
        inferredRole || formatFrequencyType(frequency.type, frequency.description);
      const callsign = cleanFrequencyDetail(frequency.callsign);
      const description = cleanFrequencyDetail(frequency.description);
      const detail =
        callsign && callsign !== role
          ? callsign
          : description && description !== role
            ? description
            : "";
      return { id: frequency.id, role, inferredRole, detail, frequencyMhz };
    })
    .sort((left, right) => {
      const rank = atcRoleRank(left.inferredRole) - atcRoleRank(right.inferredRole);
      if (rank !== 0) return rank;
      return (left.frequencyMhz ?? 0) - (right.frequencyMhz ?? 0);
    });

  return (
    <div className="atc-wayfinding-panel flex shrink-0 flex-col pb-5">
      <div className="sidebar-secondary-heading">
        <h2>{t("sidebar.atcPanel.title")}</h2>
        <span className="sidebar-secondary-heading__meta">
          {t("sidebar.atcPanel.channels", { count: frequencies.length })}
        </span>
      </div>
      {normalizedIcao ? (
        <a
          href={liveAtcHref}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="atc-live-link"
        >
          <span className="atc-live-link__label">
            <RadioTower aria-hidden="true" className="size-4 shrink-0" strokeWidth={1.8} />
            <span>{t("sidebar.atcPanel.liveAtc", { icao: normalizedIcao })}</span>
          </span>
          <ExternalLink aria-hidden="true" className="size-3.5 shrink-0 opacity-70" strokeWidth={1.9} />
        </a>
      ) : null}
      {rows.length === 0 ? (
        <div className="soft-empty-state">
          <span><RadioTower className="size-4" strokeWidth={1.8} /></span>
          <p>{t("sidebar.atcPanel.empty")}</p>
        </div>
      ) : (
        <div className="app-list-motion atc-freq-table flex flex-col">
          {rows.map((row, index) => (
            <div
              key={row.id || `${row.inferredRole}-${row.frequencyMhz}-${index}`}
              className="atc-freq-row"
            >
              <div className="atc-freq-row__info">
                <div className="atc-freq-row__role">
                  {ATC_ROLE_LABEL_KEYS[row.role] ? t(ATC_ROLE_LABEL_KEYS[row.role]) : row.role}
                </div>
                {row.detail ? (
                  <div className="atc-freq-row__detail">
                    {row.detail}
                  </div>
                ) : null}
              </div>
              <span
                className="atc-freq-row__mhz notranslate"
                translate="no"
              >
                <AnimatedNumber value={formatFrequencyBadge(row.frequencyMhz)} />
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function SpottingPanel({
  spots = [],
  selectedSpotId = "",
  onSelectSpot,
  t,
}) {
  const countKey =
    spots.length === 1 ? "watcherMode.countOne" : "watcherMode.countMany";
  return (
    <div className="spotting-wayfinding-panel flex shrink-0 flex-col pb-5">
      <div className="sidebar-secondary-heading">
        <h2>{t("watcherMode.cardsTitle")}</h2>
        <span className="sidebar-secondary-heading__meta">
          {t(countKey, { count: spots.length })}
        </span>
      </div>
      {spots.length === 0 ? (
        <div className="soft-empty-state">
          <span><Camera className="size-4" strokeWidth={1.8} /></span>
          <p>{t("watcherMode.empty")}</p>
        </div>
      ) : null}
      <div className="app-list-motion spotting-spot-list">
        {spots.map((spot) => {
          const active = Boolean(selectedSpotId && selectedSpotId === spot.id);
          return (
            <button
              type="button"
              key={spot.id}
              data-active={active ? "true" : undefined}
              onClick={() => onSelectSpot?.(spot.id)}
              className="spotting-spot-item"
            >
              <div className="spotting-spot-item__header">
                <div className="spotting-spot-item__title">
                  {spot.name || spot.title || spot.category || "Spotter location"}
                </div>
                {spot.spotNumber ? (
                  <span className="spotting-spot-item__index">
                    #{spot.spotNumber}
                  </span>
                ) : null}
              </div>
              <p className="spotting-spot-item__body">
                {spot.what || spot.category || spot.sourceLabel || "Photo guide"}
              </p>
              {spot.focalLength || spot.when ? (
                <div className="spotting-spot-item__meta">
                  {[spot.focalLength, spot.when].filter(Boolean).join(" · ")}
                </div>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function formatFrequencyBadge(value) {
  const frequency = Number(value);
  if (!Number.isFinite(frequency)) return "—";
  return frequency.toFixed(3);
}

function cleanFrequencyDetail(value: unknown) {
  const text = String(value ?? "").trim();
  return text === "<nil>" ? "" : text;
}

const ATC_ROLE_LABEL_KEYS: Record<string, string> = {
  Clearance: "sidebar.atcPanel.clearance",
  Ground: "sidebar.atcPanel.ground",
  Tower: "sidebar.atcPanel.tower",
  Approach: "sidebar.atcPanel.approach",
  Departure: "sidebar.atcPanel.departure",
  Gate: "sidebar.atcPanel.gate",
  "Airport frequency": "sidebar.atcPanel.other",
  Other: "sidebar.atcPanel.other",
};

function formatFrequencyType(value, description = "") {
  const inferred = inferFrequencyType(description);
  if (inferred) return inferred;
  if (/^\d+$/.test(String(value || "").trim())) return "Airport frequency";
  const text = String(value || "other").replace(/-/g, " ");
  return text.replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function inferFrequencyType(description) {
  const normalized = String(description || "").toUpperCase();
  if (/\bAPP(ROACH)?\b/.test(normalized)) return "Approach";
  if (/\bDEP(ARTURE)?\b/.test(normalized)) return "Departure";
  if (/\bTWR\b|\bTOWER\b/.test(normalized)) return "Tower";
  if (/\bGND\b|\bGROUND\b/.test(normalized)) return "Ground";
  if (/\bCLNC\b|\bCLD\b|\bCLR\b|\bCLEARANCE\b/.test(normalized)) {
    return "Clearance";
  }
  if (/\bATIS\b/.test(normalized)) return "ATIS";
  if (/\bUNICOM\b/.test(normalized)) return "UNICOM";
  if (/\bCTAF\b/.test(normalized)) return "CTAF";
  if (/\bGATE\b/.test(normalized)) return "Gate";
  return "";
}
