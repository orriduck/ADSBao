import { useEffect, useRef } from "react";
import { ArrowUpRight, ChevronRight } from "lucide-react";
import { AirportListRow } from "./AirportListRow";
import {
  airportDirectoryCode,
  airportDisplayName,
  airportSubtitle,
} from "@/utils/airport";
import { useI18n } from "@/features/app-shell/i18n/useI18n";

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
  const featuredTopic = topics[0] || null;
  const hubsTopic = topics[1] || null;
  const secondaryTopics = topics.slice(2);

  return (
    <div className="home-bento-flow">
      {featuredTopic ? (
        <section
          className="home-bento-band"
          aria-labelledby={`airport-discovery-${featuredTopic.id}`}
        >
          <div className="home-bento-band__head">
            <h2
              id={`airport-discovery-${featuredTopic.id}`}
              className="home-bento-band__title"
            >
              {t(featuredTopic.titleKey)}
            </h2>
            {featuredTopic.descriptionKey ? (
              <p className="home-bento-band__desc">
                {t(featuredTopic.descriptionKey)}
              </p>
            ) : null}
          </div>

          <div className="home-featured-grid">
            {featuredTopic.airports.map((airport) => (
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
              className="home-bento-panel apple-surface-card home-bento-panel--hubs"
              aria-labelledby={`airport-discovery-${hubsTopic.id}`}
            >
              <div className="home-bento-panel__header">
                <h2
                  id={`airport-discovery-${hubsTopic.id}`}
                  className="home-bento-panel__title"
                >
                  {t(hubsTopic.titleKey)}
                </h2>
                {hubsTopic.descriptionKey ? (
                  <p className="home-bento-panel__desc">
                    {t(hubsTopic.descriptionKey)}
                  </p>
                ) : null}
              </div>

              <div className="home-hubs-grid">
                {hubsTopic.airports.map((airport) => (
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
                    <h2
                      id={`airport-discovery-${topic.id}`}
                      className="home-bento-panel__title"
                    >
                      {t(topic.titleKey)}
                    </h2>
                    {topic.descriptionKey ? (
                      <p className="home-bento-panel__desc">
                        {t(topic.descriptionKey)}
                      </p>
                    ) : null}
                  </div>

                  <ul className="dither-list flex flex-col">
                    {topic.airports.map((airport) => (
                      <DirectoryAirportRow
                        key={airport.icao || airport.code || airport.name}
                        airport={airport}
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
      {subtitle ? <span className="home-hub-cell__sub">{subtitle}</span> : null}
    </button>
  );
}

function DirectoryAirportRow({ airport, onOpen, onPrefetch }) {
  const { locale } = useI18n();
  const code = airportDirectoryCode(airport);
  const prefetchHandlers = useAirportPrefetchIntent(airport, onPrefetch);

  return (
    <li {...prefetchHandlers}>
      <AirportListRow
        as="button"
        className="airport-list-row--directory"
        onClick={() => onOpen(airport)}
        pill={code}
        railMotionKind="code"
        title={airportDisplayName(airport, locale)}
        subtitle={airportSubtitle(airport, locale)}
        trailing={<ChevronRight className="h-4 w-4" aria-hidden="true" />}
      />
    </li>
  );
}
