import { useEffect, useMemo, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowUpRight, ChevronRight, Navigation } from "lucide-react";
import { Button, Glass, SearchField } from "glisse";
import BrandLogo from "@/components/brand/BrandLogo";
import { APP_VERSION_TAG } from "@/config/version";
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
import {
  airportDirectoryCode,
  airportDisplayName,
  airportSubtitle,
} from "@/utils/airport";

const HERO_FEATURED_ORDER = ["KSFO", "KBOS", "EHAM", "KJFK"] as const;
const PREFETCH_INTENT_DELAY_MS = 120;

function formatCoordinatePair(lat: unknown, lon: unknown) {
  const latNum = Number(lat);
  const lonNum = Number(lon);
  if (!Number.isFinite(latNum) || !Number.isFinite(lonNum)) return "";
  const ns = latNum >= 0 ? "N" : "S";
  const ew = lonNum >= 0 ? "E" : "W";
  return `${Math.abs(latNum).toFixed(2)}°${ns} · ${Math.abs(lonNum).toFixed(2)}°${ew}`;
}

export default function AirportSearchPanel({
  onOpenAirport,
  onPrefetchAirport,
  onTrackFlight,
}) {
  const { locale, t } = useI18n();
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const commandStageRef = useRef<HTMLDivElement>(null);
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

  const featuredShowcaseAirports = useMemo(() => {
    const byIcao = new Map<string, any>();
    staticDiscoveryAirports.forEach((airport) => {
      const key = String(airport.icao || "").toUpperCase();
      if (key) byIcao.set(key, airport);
    });
    const ordered = HERO_FEATURED_ORDER.map((icao) => byIcao.get(icao)).filter(
      Boolean,
    );
    return ordered.length > 0
      ? ordered
      : (discoveryTopics[0]?.airports || []).slice(0, 4);
  }, [discoveryTopics, staticDiscoveryAirports]);

  const mobileRailAirports = useMemo(() => {
    const spotters = discoveryTopics[0]?.airports || [];
    const jfk = staticDiscoveryAirports.find(
      (airport) => String(airport.icao || "").toUpperCase() === "KJFK",
    );
    return jfk ? [...spotters, jfk] : spotters;
  }, [discoveryTopics, staticDiscoveryAirports]);

  const isSearching = Boolean(query.trim());

  useEffect(() => {
    if (!isSearching) return;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target || commandStageRef.current?.contains(target)) return;
      setQuery("");
    };
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [isSearching, setQuery]);

  return (
    <div className="home-showcase">
      <section className="home-hero" aria-label={t("search.discovery.pageTitle")}>
        <div className="home-hero__primary">
          <div className="home-eyebrow">
            <BrandLogo size={24} className="home-eyebrow__logo" />
            <span className="home-eyebrow__brand">ADSBao</span>
            <span className="home-eyebrow__dot" aria-hidden="true">
              ·
            </span>
            <span className="home-eyebrow__version">{APP_VERSION_TAG}</span>
          </div>

          <h1 className="home-hero__headline">
            {t("search.discovery.heroTitle")}
          </h1>
          <p className="home-hero__subtitle">{t("app.siteDescription")}</p>

          <div ref={commandStageRef} className="home-command-stage">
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
                icon={
                  <Navigation className="size-4 stroke-[1.9]" aria-hidden="true" />
                }
                onClick={handleOpenNearMe}
              >
                {t("search.discovery.heroShortNearMe")}
              </Button>
            </div>

            {isSearching ? (
              <div
                id="home-search-results"
                ref={resultsRef}
                onKeyDown={navigateResults}
                className="home-search-overlay"
              >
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
              </div>
            ) : null}
          </div>

          {!isSearching ? (
            <Glass
              interactive
              variant="regular"
              className="home-mobile-near-me md:hidden"
            >
              <button
                type="button"
                onClick={handleOpenNearMe}
                className="home-mobile-near-me__btn"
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
            </Glass>
          ) : null}

          <p className="home-hero__specs">{t("search.discovery.heroSpecs")}</p>
        </div>

        <div
          className="home-hero__showcase hidden lg:grid"
          aria-label={t("search.discovery.spotterFavorites.title")}
        >
          {featuredShowcaseAirports.map((airport, index) => (
            <HeroGlassHubCard
              key={airport.icao || airport.code}
              airport={airport}
              locale={locale}
              t={t}
              layout={index === 0 ? "hero" : index === 3 ? "wide" : "compact"}
              onOpen={openAirport}
              onPrefetch={onPrefetchAirport}
            />
          ))}
        </div>
      </section>

      {!isSearching && mobileRailAirports.length > 0 ? (
        <section
          className="home-mobile-rail-section lg:hidden"
          aria-labelledby="home-mobile-spotter-rail"
        >
          <div className="home-section-head">
            <h2 id="home-mobile-spotter-rail" className="home-section-head__title">
              {t("search.discovery.spotterFavorites.title")}
            </h2>
            <p className="home-section-head__desc">
              {t("search.discovery.spotterFavorites.description")}
            </p>
          </div>
          <div className="home-mobile-rail" role="list">
            {mobileRailAirports.map((airport) => (
              <div
                key={airport.icao || airport.code}
                className="home-mobile-rail__slide"
                role="listitem"
              >
                <HeroGlassHubCard
                  airport={airport}
                  locale={locale}
                  t={t}
                  layout="rail"
                  onOpen={openAirport}
                  onPrefetch={onPrefetchAirport}
                />
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <div className="home-directory-region">
        <AirportDiscoveryPanel
          topics={discoveryTopics}
          onOpen={openAirport}
          onPrefetch={onPrefetchAirport}
        />
      </div>
    </div>
  );
}

function useAirportPrefetchIntent(airport, onPrefetch) {
  const prefetchTimerRef = useRef<number | null>(null);

  const cancelPrefetch = () => {
    if (prefetchTimerRef.current == null) return;
    window.clearTimeout(prefetchTimerRef.current);
    prefetchTimerRef.current = null;
  };

  const schedulePrefetch = () => {
    cancelPrefetch();
    prefetchTimerRef.current = window.setTimeout(() => {
      prefetchTimerRef.current = null;
      onPrefetch?.(airport);
    }, PREFETCH_INTENT_DELAY_MS);
  };

  useEffect(() => cancelPrefetch, [airport, onPrefetch]);

  return {
    onMouseEnter: schedulePrefetch,
    onMouseLeave: cancelPrefetch,
    onFocus: schedulePrefetch,
    onBlur: cancelPrefetch,
    onMouseDown: cancelPrefetch,
  };
}

function HeroGlassHubCard({
  airport,
  locale,
  t,
  layout,
  onOpen,
  onPrefetch,
}: {
  airport: any;
  locale: string;
  t: (key: string) => string;
  layout: "hero" | "compact" | "wide" | "rail";
  onOpen: (airport: any) => void;
  onPrefetch?: (airport: any) => void;
}) {
  const code = airportDirectoryCode(airport);
  const icao = String(airport.icao || "").toUpperCase();
  const name = airportDisplayName(airport, locale);
  const subtitle = airportSubtitle(airport, locale);
  const discoveryTag = airport.discoveryLabelKey
    ? t(airport.discoveryLabelKey)
    : "";
  const coords = formatCoordinatePair(airport.lat, airport.lon);
  const prefetchHandlers = useAirportPrefetchIntent(airport, onPrefetch);

  return (
    <Glass
      interactive
      variant="regular"
      className={`home-glass-hub home-glass-hub--${layout}`}
    >
      <button
        type="button"
        className="home-glass-hub__btn group"
        onClick={() => onOpen(airport)}
        {...prefetchHandlers}
      >
        <div className="home-glass-hub__top">
          <div className="home-glass-hub__codes">
            <span className="home-glass-hub__iata">{code}</span>
            {icao && icao !== code ? (
              <span className="home-glass-hub__icao">{icao}</span>
            ) : null}
          </div>
          <ArrowUpRight className="home-glass-hub__arrow" aria-hidden="true" />
        </div>

        <div className="home-glass-hub__copy">
          <span className="home-glass-hub__name">{name}</span>
          {subtitle ? (
            <span className="home-glass-hub__subtitle">{subtitle}</span>
          ) : null}
        </div>

        <div className="home-glass-hub__footer">
          {discoveryTag ? (
            <span className="home-glass-hub__tag">{discoveryTag}</span>
          ) : (
            <span />
          )}
          {coords ? (
            <span className="home-glass-hub__coords">{coords}</span>
          ) : null}
        </div>
      </button>
    </Glass>
  );
}
