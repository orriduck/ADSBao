import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, ChevronRight } from "lucide-react";
import GlassLens from "@/components/ui/glass-lens/GlassLens";
import { AirportListRow } from "./AirportListRow";
import {
  airportDirectoryCode,
  airportDisplayName,
  airportSubtitle,
} from "@/utils/airport";
import { useI18n } from "@/hooks/useI18n";

const PREFETCH_INTENT_DELAY_MS = 120;

function formatCoordinatePair(lat: unknown, lon: unknown) {
  const latNum = Number(lat);
  const lonNum = Number(lon);
  if (!Number.isFinite(latNum) || !Number.isFinite(lonNum)) return "";
  const ns = latNum >= 0 ? "N" : "S";
  const ew = lonNum >= 0 ? "E" : "W";
  return `${Math.abs(latNum).toFixed(2)}°${ns} · ${Math.abs(lonNum).toFixed(2)}°${ew}`;
}

export default function AirportDiscoveryPanel({
  topics = [],
  onOpen,
  onPrefetch,
}) {
  const { locale, t } = useI18n();
  const [selectedTopicId, setSelectedTopicId] = useState<string>("all");

  const featuredTopic = topics[0] || null;
  const hubsTopic = topics[1] || null;
  const secondaryTopics = topics.slice(2);
  const activeSingleTopic =
    selectedTopicId === "all"
      ? null
      : topics.find((topic) => topic.id === selectedTopicId) || null;

  return (
    <section
      className="cinema-explore"
      aria-labelledby="cinema-explore-heading"
    >
      <div className="cinema-section-inner">
        <header className="cinema-explore__header">
          <span className="cinema-explore__eyebrow">
            {t("search.discovery.cinema.exploreEyebrow")}
          </span>
          <h2 id="cinema-explore-heading" className="cinema-explore__title">
            {t("search.discovery.cinema.exploreTitle")}
          </h2>
          <p className="cinema-explore__subtitle">
            {t("search.discovery.cinema.exploreSubtitle")}
          </p>

          {topics.length > 1 ? (
            <div
              className="cinema-explore__pills glass-lens-host"
              role="tablist"
              aria-label={t("search.discovery.network.label")}
            >
              <GlassLens activeKey={selectedTopicId} layoutKey={locale} />
              <button
                type="button"
                role="tab"
                aria-selected={selectedTopicId === "all"}
                className={`cinema-filter-pill${selectedTopicId === "all" ? " is-active" : ""}`}
                onClick={() => setSelectedTopicId("all")}
              >
                {t("search.discovery.cinema.filterAll")}
              </button>
              {topics.map((topic) => (
                <button
                  key={topic.id}
                  type="button"
                  role="tab"
                  aria-selected={selectedTopicId === topic.id}
                  className={`cinema-filter-pill${selectedTopicId === topic.id ? " is-active" : ""}`}
                  onClick={() => setSelectedTopicId(topic.id)}
                >
                  {t(topic.titleKey)}
                </button>
              ))}
            </div>
          ) : null}
        </header>

        {activeSingleTopic ? (
          <div key={selectedTopicId} className="home-bento-band adsbao-panel-swap">
            <div className="home-bento-band__head">
              <h3 className="home-bento-band__title">
                {t(activeSingleTopic.titleKey)}
              </h3>
              {activeSingleTopic.descriptionKey ? (
                <p className="home-bento-band__desc">
                  {t(activeSingleTopic.descriptionKey)}
                </p>
              ) : null}
            </div>
            <div className="home-featured-grid">
              {activeSingleTopic.airports.map((airport) => (
                <FeaturedAirportTile
                  key={airport.icao || airport.code || airport.name}
                  airport={airport}
                  locale={locale}
                  t={t}
                  onOpen={onOpen}
                  onPrefetch={onPrefetch}
                />
              ))}
            </div>
          </div>
        ) : (
          <div key={selectedTopicId} className="home-bento-flow adsbao-panel-swap">
            {featuredTopic ? (
              <section
                className="home-bento-band"
                aria-labelledby={`airport-discovery-${featuredTopic.id}`}
              >
                <div className="home-bento-band__head">
                  <h3
                    id={`airport-discovery-${featuredTopic.id}`}
                    className="home-bento-band__title"
                  >
                    {t(featuredTopic.titleKey)}
                  </h3>
                  {featuredTopic.descriptionKey ? (
                    <p className="home-bento-band__desc">
                      {t(featuredTopic.descriptionKey)}
                    </p>
                  ) : null}
                </div>

                <div className="home-featured-grid">
                  {featuredTopic.airports.slice(0, 3).map((airport) => (
                    <FeaturedAirportTile
                      key={airport.icao || airport.code || airport.name}
                      airport={airport}
                      locale={locale}
                      t={t}
                      onOpen={onOpen}
                      onPrefetch={onPrefetch}
                    />
                  ))}
                </div>
              </section>
            ) : null}

            {hubsTopic || secondaryTopics.length > 0 ? (
              <div className="home-bento-matrix">
                {hubsTopic ? (
                  <section
                    className="home-bento-panel apple-surface-card airport-discovery-topic home-bento-panel--hubs"
                    aria-labelledby={`airport-discovery-${hubsTopic.id}`}
                  >
                    <div className="home-bento-panel__header">
                      <h3
                        id={`airport-discovery-${hubsTopic.id}`}
                        className="home-bento-panel__title"
                      >
                        {t(hubsTopic.titleKey)}
                      </h3>
                      {hubsTopic.descriptionKey ? (
                        <p className="home-bento-panel__desc">
                          {t(hubsTopic.descriptionKey)}
                        </p>
                      ) : null}
                    </div>

                    <div className="home-hubs-grid">
                      {hubsTopic.airports.slice(0, 6).map((airport) => (
                        <HubAirportCell
                          key={airport.icao || airport.code || airport.name}
                          airport={airport}
                          locale={locale}
                          t={t}
                          onOpen={onOpen}
                          onPrefetch={onPrefetch}
                        />
                      ))}
                    </div>

                    <ul className="dither-list home-hubs-mobile-list flex flex-col">
                      {hubsTopic.airports.slice(0, 6).map((airport) => (
                        <DirectoryAirportRow
                          key={airport.icao || airport.code || airport.name}
                          airport={airport}
                          locale={locale}
                          onOpen={onOpen}
                          onPrefetch={onPrefetch}
                        />
                      ))}
                    </ul>
                  </section>
                ) : null}

                {secondaryTopics.length > 0 ? (
                  <div className="home-bento-side-stack">
                    {secondaryTopics.map((topic) => (
                      <section
                        key={topic.id}
                        className="home-bento-panel apple-surface-card airport-discovery-topic"
                        aria-labelledby={`airport-discovery-${topic.id}`}
                      >
                        <div className="home-bento-panel__header">
                          <h3
                            id={`airport-discovery-${topic.id}`}
                            className="home-bento-panel__title"
                          >
                            {t(topic.titleKey)}
                          </h3>
                          {topic.descriptionKey ? (
                            <p className="home-bento-panel__desc">
                              {t(topic.descriptionKey)}
                            </p>
                          ) : null}
                        </div>

                        <ul className="dither-list flex flex-col">
                          {topic.airports.slice(0, 3).map((airport) => (
                            <DirectoryAirportRow
                              key={airport.icao || airport.code || airport.name}
                              airport={airport}
                              locale={locale}
                              onOpen={onOpen}
                              onPrefetch={onPrefetch}
                            />
                          ))}
                        </ul>
                      </section>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        )}
      </div>
    </section>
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

function FeaturedAirportTile({ airport, locale, t, onOpen, onPrefetch }) {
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
    <button
      type="button"
      className="home-featured-tile apple-surface-card group"
      onClick={() => onOpen(airport)}
      {...prefetchHandlers}
    >
      <div className="home-featured-tile__top">
        <div className="home-featured-tile__codes">
          <span className="home-featured-tile__iata">{code}</span>
          {icao && icao !== code ? (
            <span className="home-featured-tile__icao">{icao}</span>
          ) : null}
        </div>
        <ArrowUpRight className="home-featured-tile__arrow" aria-hidden="true" />
      </div>

      <div className="home-featured-tile__copy">
        <span className="home-featured-tile__name">{name}</span>
        {subtitle ? (
          <span className="home-featured-tile__subtitle">{subtitle}</span>
        ) : null}
      </div>

      <div className="home-featured-tile__footer">
        {discoveryTag ? (
          <span className="home-featured-tile__tag">{discoveryTag}</span>
        ) : (
          <span />
        )}
        {coords ? (
          <span className="home-featured-tile__coords">{coords}</span>
        ) : null}
      </div>
    </button>
  );
}

function HubAirportCell({ airport, locale, t, onOpen, onPrefetch }) {
  const code = airportDirectoryCode(airport);
  const name = airportDisplayName(airport, locale);
  const subtitle = airportSubtitle(airport, locale);
  const discoveryTag = airport.discoveryLabelKey
    ? t(airport.discoveryLabelKey)
    : "";
  const prefetchHandlers = useAirportPrefetchIntent(airport, onPrefetch);

  return (
    <button
      type="button"
      className="home-hub-cell group"
      onClick={() => onOpen(airport)}
      {...prefetchHandlers}
    >
      <div className="home-hub-cell__head">
        <span className="home-hub-cell__code">{code}</span>
        {discoveryTag ? (
          <span className="home-hub-cell__tag">{discoveryTag}</span>
        ) : null}
        <ChevronRight className="home-hub-cell__chevron" aria-hidden="true" />
      </div>
      <span className="home-hub-cell__name">{name}</span>
      {subtitle ? (
        <span className="home-hub-cell__subtitle">{subtitle}</span>
      ) : null}
    </button>
  );
}

function DirectoryAirportRow({ airport, locale, onOpen, onPrefetch }) {
  const prefetchHandlers = useAirportPrefetchIntent(airport, onPrefetch);
  const code = airportDirectoryCode(airport);
  const name = airportDisplayName(airport, locale);
  const subtitle = airportSubtitle(airport, locale);

  return (
    <li>
      <AirportListRow
        as="button"
        type="button"
        pill={code}
        railMotionKind="code"
        title={name}
        subtitle={subtitle}
        trailing={
          <ChevronRight
            className="size-3.5 opacity-45 transition-transform duration-150 group-hover:translate-x-0.5"
            aria-hidden="true"
          />
        }
        onClick={() => onOpen(airport)}
        {...prefetchHandlers}
      />
    </li>
  );
}
