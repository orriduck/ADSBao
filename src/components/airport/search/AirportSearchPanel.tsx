import { useMemo, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronRight, Navigation } from "lucide-react";
import { Button, SearchField } from "glisse";
import BrandLogo from "@/components/brand/BrandLogo";
import {
  createAirportSelection,
  resolveHomeSearchDestination,
  resolveTrackableCallsign,
} from "@/features/airport/search/airportSearchModel";
import { AirportSearchResults } from "./AirportSearchResults";
import AirportDiscoveryPanel from "./AirportDiscoveryPanel";
import { useAirportSearch } from "@/features/airport/search/useAirportSearch";
import { useI18n } from "@/features/app-shell/i18n/useI18n";
import { setLocaleSearchParam } from "@/features/app-shell/i18n/i18nModel";
import { requestNearMeDeviceOrientationPermission } from "@/features/airport/nearby/nearMeLocationModel";
import { airportDirectoryCode, airportDisplayName } from "@/utils/airport";

const RADAR_BEACON_POSITIONS = [
  { x: 30, y: 31, labelAlign: "right" as const },
  { x: 69, y: 42, labelAlign: "left" as const },
  { x: 42, y: 69, labelAlign: "right" as const },
];

export default function AirportSearchPanel({
  onOpenAirport,
  onPrefetchAirport,
  onTrackFlight,
}) {
  const { locale, t } = useI18n();
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const {
    query,
    setQuery,
    rows,
    discoveryTopics,
    staticDiscoveryAirports,
    loading,
    error,
    retry,
  } = useAirportSearch();

  const openAirport = (airport) => {
    onOpenAirport(createAirportSelection(airport));
  };

  const handleOpenNearMe = () => {
    void requestNearMeDeviceOrientationPermission().finally(() => {
      navigate(setLocaleSearchParam("/here", "", locale));
    });
  };

  const resolvedTrackingCallsign = resolveTrackableCallsign({
    query,
    rows,
    staticAirports: staticDiscoveryAirports,
  });

  const trackingCallsign =
    loading && /^[A-Z]+$/.test(resolvedTrackingCallsign)
      ? ""
      : resolvedTrackingCallsign;
  const resultCount = rows.length + (trackingCallsign ? 1 : 0);
  const countLabel = loading
    ? t("search.resultCountLoading")
    : t(resultCount === 1 ? "search.resultCountOne" : "search.resultCountMany", {
        count: resultCount,
      });

  const clearSearch = () => {
    setQuery("");
    inputRef.current?.focus();
  };

  const resultButtons = () =>
    Array.from(
      resultsRef.current?.querySelectorAll<HTMLButtonElement>(
        "[data-search-result]",
      ) || [],
    );

  const navigateResults = (event) => {
    if (event.nativeEvent.isComposing) return;
    const buttons = resultButtons();
    const index = buttons.indexOf(event.target);
    if (event.key === "Escape") {
      event.preventDefault();
      inputRef.current?.focus();
    } else if (
      ["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key) &&
      index >= 0
    ) {
      event.preventDefault();
      if (event.key === "ArrowUp" && index === 0) inputRef.current?.focus();
      else
        buttons[
          event.key === "Home"
            ? 0
            : event.key === "End"
              ? buttons.length - 1
              : Math.min(
                  buttons.length - 1,
                  index + (event.key === "ArrowDown" ? 1 : -1),
                )
        ]?.focus();
    }
  };

  const doSearch = (event) => {
    event.preventDefault();
    if (event.nativeEvent.isComposing) return;
    const destination = resolveHomeSearchDestination({
      query,
      rows,
      staticAirports: staticDiscoveryAirports,
    });
    if (destination?.type === "airport") openAirport(destination.airport);
    if (destination?.type === "aircraft" && trackingCallsign)
      onTrackFlight?.(destination.callsign);
  };

  const quickJumpAirports = useMemo(() => {
    const featured = discoveryTopics[0]?.airports || [];
    const hubs = discoveryTopics[1]?.airports || [];
    return [...featured, ...hubs.slice(0, 2)].slice(0, 5);
  }, [discoveryTopics]);

  const radarBeacons = useMemo(
    () => (discoveryTopics[0]?.airports || []).slice(0, 3),
    [discoveryTopics],
  );

  const isSearching = Boolean(query.trim());

  return (
    <div className="home-showcase">
      <section className="home-hero" aria-label={t("search.discovery.pageTitle")}>
        <div className="home-hero__primary">
          <div className="home-brand-lockup">
            <BrandLogo size={28} className="home-brand-lockup__logo" />
            <span className="home-brand-lockup__name">ADSBao</span>
          </div>

          <h1 className="home-hero__headline">
            {t("search.discovery.heroTitle")}
          </h1>
          <p className="home-hero__subtitle">{t("app.siteDescription")}</p>

          <div className="home-command-bar">
            <form
              role="search"
              aria-label={t("search.placeholder")}
              onSubmit={doSearch}
              className="home-search-bar pointer-events-auto"
            >
              <SearchField
                ref={inputRef}
                size="lg"
                aria-label={t("search.placeholder")}
                aria-controls="home-search-results"
                aria-describedby={isSearching ? "home-search-status" : undefined}
                enterKeyHint="search"
                autoComplete="off"
                spellCheck={false}
                onKeyDown={(event) => {
                  if (event.nativeEvent.isComposing) return;
                  if (event.key === "ArrowDown") {
                    event.preventDefault();
                    resultButtons()[0]?.focus();
                  } else if (event.key === "Escape" && query) {
                    event.preventDefault();
                    clearSearch();
                  }
                }}
                value={query}
                onValueChange={setQuery}
                placeholder={t("search.placeholder")}
                style={{ maxWidth: "none" }}
              />
            </form>

            <Button
              size="lg"
              className="home-near-me-btn hidden md:inline-flex"
              icon={<Navigation className="size-4 stroke-[1.9]" aria-hidden="true" />}
              onClick={handleOpenNearMe}
            >
              {t("search.discovery.heroShortNearMe")}
            </Button>
          </div>

          {!isSearching ? (
            <>
              <button
                type="button"
                onClick={handleOpenNearMe}
                className="home-mobile-near-me apple-surface-card md:hidden"
              >
                <span className="home-nearby-card__icon-well" aria-hidden="true">
                  <Navigation className="size-[15px] stroke-[1.9]" />
                </span>
                <span className="home-mobile-near-me__copy">
                  <span className="home-mobile-near-me__title">
                    {t("search.discovery.nearby.cta")}
                  </span>
                  <span className="home-mobile-near-me__hint">
                    {t("search.discovery.nearby.ctaHint")}
                  </span>
                </span>
                <ChevronRight
                  className="home-mobile-near-me__chevron size-4"
                  aria-hidden="true"
                />
              </button>

              {quickJumpAirports.length > 0 ? (
                <div className="home-quick-jumps" aria-label={t("search.discovery.network.label")}>
                  {quickJumpAirports.map((airport) => {
                    const code = airportDirectoryCode(airport);
                    return (
                      <button
                        key={airport.icao || code}
                        type="button"
                        className="home-quick-jump-pill"
                        onClick={() => openAirport(airport)}
                        onMouseEnter={() => onPrefetchAirport?.(airport)}
                        onFocus={() => onPrefetchAirport?.(airport)}
                      >
                        <span className="home-quick-jump-pill__code">{code}</span>
                        <span className="home-quick-jump-pill__city">
                          {airport.city}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </>
          ) : null}
        </div>

        {!isSearching ? (
          <div className="home-hero__visual hidden lg:block">
            <HomeRadarScopeCard
              beacons={radarBeacons}
              locale={locale}
              onOpen={openAirport}
              onPrefetch={onPrefetchAirport}
            />
          </div>
        ) : null}
      </section>

      <div
        id="home-search-results"
        ref={resultsRef}
        onKeyDown={navigateResults}
        className="home-directory-region"
      >
        {isSearching ? (
          <AirportSearchResults
            query={query}
            rows={rows}
            loading={loading}
            error={error}
            countLabel={countLabel}
            onRetry={() => {
              retry();
              inputRef.current?.focus();
            }}
            onClear={clearSearch}
            onOpen={openAirport}
            onPrefetch={onPrefetchAirport}
            trackingCallsign={trackingCallsign}
            onTrackFlight={onTrackFlight}
          />
        ) : (
          <AirportDiscoveryPanel
            topics={discoveryTopics}
            onOpen={openAirport}
            onPrefetch={onPrefetchAirport}
          />
        )}
      </div>
    </div>
  );
}

function HomeRadarScopeCard({
  beacons,
  locale,
  onOpen,
  onPrefetch,
}: {
  beacons: any[];
  locale: string;
  onOpen: (airport: any) => void;
  onPrefetch?: (airport: any) => void;
}) {
  return (
    <div className="home-radar-card apple-surface-card">
      <div className="home-radar-card__meta-top">
        <span className="home-radar-card__live-tag">
          <span className="home-radar-card__live-dot" aria-hidden="true" />
          ADS-B · LIVE
        </span>
        <span className="home-radar-card__range">30 NM</span>
      </div>

      <div className="home-radar-card__scope">
        <svg
          viewBox="0 0 360 280"
          fill="none"
          aria-hidden="true"
          className="home-radar-card__svg"
        >
          <defs>
            <linearGradient
              id="home-radar-sweep-grad"
              x1="180"
              y1="140"
              x2="262"
              y2="34"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="var(--soft-accent)" stopOpacity="0" />
              <stop offset="100%" stopColor="var(--soft-accent)" stopOpacity="0.22" />
            </linearGradient>
          </defs>

          {/* Subtle GPU-composited radar sweep wedge */}
          <g className="home-radar-sweep">
            <path
              d="M 180 140 L 180 6 A 134 134 0 0 1 268 38 Z"
              fill="url(#home-radar-sweep-grad)"
            />
            <line
              x1="180"
              y1="140"
              x2="268"
              y2="38"
              className="home-radar-sweep__lead"
            />
          </g>

          {/* Range rings */}
          <circle cx="180" cy="140" r="46" className="home-radar-ring" />
          <circle cx="180" cy="140" r="92" className="home-radar-ring" />
          <circle
            cx="180"
            cy="140"
            r="134"
            className="home-radar-ring home-radar-ring--outer"
          />

          {/* Crosshair & runway alignment axes */}
          <line x1="180" y1="8" x2="180" y2="272" className="home-radar-axis" />
          <line x1="22" y1="140" x2="338" y2="140" className="home-radar-axis" />
          <line
            x1="78"
            y1="44"
            x2="282"
            y2="236"
            className="home-radar-axis home-radar-axis--approach"
          />

          {/* Subtle approach arcs */}
          <path
            d="M 98 86 Q 148 118 180 140 T 250 118"
            className="home-radar-arc"
          />
          <path
            d="M 152 194 Q 170 166 180 140"
            className="home-radar-arc home-radar-arc--secondary"
          />

          {/* Parallel runway center mark */}
          <g transform="translate(180 140) rotate(-32)">
            <line x1="-18" y1="-3" x2="18" y2="-3" className="home-radar-runway" />
            <line x1="-14" y1="3" x2="14" y2="3" className="home-radar-runway" />
          </g>

          {/* Compass degree markers */}
          <text x="180" y="20" textAnchor="middle" className="home-radar-deg">
            360°
          </text>
          <text x="334" y="143" textAnchor="end" className="home-radar-deg">
            090°
          </text>
          <text x="180" y="269" textAnchor="middle" className="home-radar-deg">
            180°
          </text>
          <text x="26" y="143" textAnchor="start" className="home-radar-deg">
            270°
          </text>
        </svg>

        {beacons.map((airport, index) => {
          const pos = RADAR_BEACON_POSITIONS[index];
          if (!pos) return null;
          const code = airportDirectoryCode(airport);
          const name = airportDisplayName(airport, locale);
          return (
            <button
              key={airport.icao || code}
              type="button"
              className="home-radar-beacon"
              style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
              title={name}
              onClick={() => onOpen(airport)}
              onMouseEnter={() => onPrefetch?.(airport)}
              onFocus={() => onPrefetch?.(airport)}
            >
              <span className="home-radar-beacon__dot" aria-hidden="true" />
              <span className="home-radar-beacon__tag">{code}</span>
            </button>
          );
        })}
      </div>

      <div className="home-radar-card__meta-bottom">
        <span>5 NM · 15 NM · 30 NM</span>
        <span>METAR · ATC · TRACKS</span>
      </div>
    </div>
  );
}
