import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronRight, Navigation, Pause, Play } from "lucide-react";
import { Button, SearchField } from "glisse";
import BrandLogo from "@/components/brand/BrandLogo";
import { ADSBAO_SITE_VERSION } from "@/config/siteMeta";
import {
  createAirportSelection,
  resolveHomeSearchDestination,
  resolveTrackableCallsign,
} from "@/models/airport/airportSearchModel";
import { AirportSearchResults } from "./AirportSearchResults";
import AirportDiscoveryPanel from "./AirportDiscoveryPanel";
import HomeCinemaHighlights from "./HomeCinemaHighlights";
import { useAirportSearch } from "@/hooks/useAirportSearch";
import { useI18n } from "@/hooks/useI18n";
import { useHorizontalScrollFade } from "@/hooks/useHorizontalScrollFade";
import { setLocaleSearchParam } from "@/models/app/i18nModel";
import { requestMotionPermission } from "@/dao/motionPermissionStore";
import { airportDirectoryCode } from "@/utils/airport";

export default function AirportSearchPanel({
  onOpenAirport,
  onPrefetchAirport,
  onTrackFlight,
}) {
  const { locale, t } = useI18n();
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const heroStageRef = useRef<HTMLDivElement>(null);
  const heroVideoRef = useRef<HTMLVideoElement>(null);

  const [heroPlaying, setHeroPlaying] = useState(() => {
    if (typeof window === "undefined") return true;
    return !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  });
  const [heroInView, setHeroInView] = useState(true);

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

  const isSearching = Boolean(query.trim());

  // Pause hero cinema video automatically when scrolled off-screen (saves GPU/battery)
  useEffect(() => {
    const node = heroStageRef.current;
    if (!node || isSearching || typeof IntersectionObserver === "undefined") {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        setHeroInView(Boolean(entries[0]?.isIntersecting));
      },
      { threshold: 0.08 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [isSearching]);

  useEffect(() => {
    const video = heroVideoRef.current;
    if (!video) return;
    if (heroPlaying && heroInView && !isSearching) {
      void video.play().catch(() => {});
    } else {
      video.pause();
    }
  }, [heroPlaying, heroInView, isSearching]);

  const openAirport = (airport) => {
    onOpenAirport(createAirportSelection(airport));
  };

  const handleOpenNearMe = () => {
    void requestMotionPermission();
    navigate(setLocaleSearchParam("/here", "", locale), {
      state: { nearMeRequested: true },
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
    return [...featured.slice(0, 3), ...hubs.slice(0, 1)].slice(0, 4);
  }, [discoveryTopics]);

  const { ref: quickJumpsRef, fadeProps: quickJumpFadeProps } =
    useHorizontalScrollFade(`${quickJumpAirports.length}:${isSearching}`);

  return (
    <div
      className={`cinema-showcase${isSearching ? " cinema-showcase--searching" : ""}`}
    >
      {/* ACT I: Full-Viewport Apple Cinema Montage Hero */}
      <section
        className={`cinema-hero${isSearching ? " cinema-hero--compact" : ""}`}
        aria-label={t("search.discovery.pageTitle")}
      >
        <div className="cinema-hero__header">
          <div className="cinema-brand-lockup">
            <BrandLogo size={24} className="cinema-brand-lockup__logo" />
            <span className="cinema-brand-lockup__name">ADSBao</span>
            <span className="subpage-version-pill">{ADSBAO_SITE_VERSION}</span>
          </div>

          <h1 className="cinema-hero__headline">
            {t("search.discovery.heroTitle")}
          </h1>

          {!isSearching ? (
            <p className="cinema-hero__subtitle">{t("app.siteDescription")}</p>
          ) : null}
        </div>

        {!isSearching ? (
          <div ref={heroStageRef} className="cinema-hero__stage">
            <div className="cinema-hero__glow" aria-hidden="true" />
            <div className="cinema-hero__frame">
              <video
                ref={heroVideoRef}
                data-glisse-backdrop=""
                className="cinema-hero__video"
                src="/media/hero-montage.mp4"
                poster="/media/hero-poster.jpg"
                autoPlay={heroPlaying}
                loop
                muted
                playsInline
                preload="auto"
                aria-hidden="true"
              />
              <div className="cinema-hero__vignette" aria-hidden="true" />
              <button
                type="button"
                className="cinema-hero__film-toggle"
                aria-label={
                  heroPlaying
                    ? t("search.discovery.cinema.pauseFilm")
                    : t("search.discovery.cinema.playFilm")
                }
                onClick={() => setHeroPlaying((prev) => !prev)}
              >
                {heroPlaying ? (
                  <Pause className="size-3.5 fill-current" aria-hidden="true" />
                ) : (
                  <Play
                    className="size-3.5 fill-current translate-x-[0.5px]"
                    aria-hidden="true"
                  />
                )}
              </button>
            </div>
          </div>
        ) : null}

        {/* Floating Liquid Glass Command Dock */}
        <div className="cinema-hero__dock">
          <div className="home-command-bar cinema-command-bar">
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
                <div
                  ref={quickJumpsRef}
                  className="cinema-quick-jumps scroll-x-fade"
                  {...quickJumpFadeProps}
                  aria-label={t("search.discovery.network.label")}
                >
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
      </section>

      {/* Search Results OR Act II (Highlights Film Reel) + Act III (Global Airspace Stage) */}
      <div
        id="home-search-results"
        ref={resultsRef}
        onKeyDown={navigateResults}
        className="cinema-body-flow"
      >
        {isSearching ? (
          <div className="cinema-search-wrap">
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
        ) : (
          <>
            <HomeCinemaHighlights onOpenNearMe={handleOpenNearMe} />
            <AirportDiscoveryPanel
              topics={discoveryTopics}
              onOpen={openAirport}
              onPrefetch={onPrefetchAirport}
            />
          </>
        )}
      </div>
    </div>
  );
}
