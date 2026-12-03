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
  // Spotter favorites are showcased in the Hero Bento (desktop) & horizontal
  // snap rail (mobile); below the fold renders the remaining curated hubs.
  const hubsTopic = topics[1] || null;
  const secondaryTopics = topics.slice(2);

  return (
    <div className="home-curated-flow">
      {hubsTopic ? (
        <section
          className="home-curated-band"
          aria-labelledby={`airport-discovery-${hubsTopic.id}`}
        >
          <div className="home-section-head">
            <h2
              id={`airport-discovery-${hubsTopic.id}`}
              className="home-section-head__title"
            >
              {t(hubsTopic.titleKey)}
            </h2>
            {hubsTopic.descriptionKey ? (
              <p className="home-section-head__desc">
                {t(hubsTopic.descriptionKey)}
              </p>
            ) : null}
          </div>

          {/* Desktop & Tablet: Wide 3-col / 2-col architectural showcase grid */}
          <div className="home-hub-showcase-grid hidden md:grid">
            {hubsTopic.airports.map((airport) => (
              <HubShowcaseCard
                key={airport.icao || airport.code || airport.name}
                airport={airport}
                locale={locale}
                t={t}
                onOpen={onOpen}
                onPrefetch={onPrefetch}
              />
            ))}
          </div>

          {/* Mobile: Clean iOS inset-grouped list */}
          <div className="apple-surface-card home-mobile-group-card airport-discovery-topic md:hidden">
            <ul className="dither-list flex flex-col">
              {hubsTopic.airports.map((airport) => (
                <DirectoryAirportRow
                  key={airport.icao || airport.code || airport.name}
                  airport={airport}
                  onOpen={onOpen}
                  onPrefetch={onPrefetch}
                />
              ))}
            </ul>
          </div>
        </section>
      ) : null}

      {secondaryTopics.length > 0 ? (
        <div className="home-secondary-grid">
          {secondaryTopics.map((topic) => (
            <section
              key={topic.id}
              className="home-curated-band"
              aria-labelledby={`airport-discovery-${topic.id}`}
            >
              <div className="home-section-head home-section-head--stacked">
                <h2
                  id={`airport-discovery-${topic.id}`}
                  className="home-section-head__title"
                >
                  {t(topic.titleKey)}
                </h2>
                {topic.descriptionKey ? (
                  <p className="home-section-head__desc">
                    {t(topic.descriptionKey)}
                  </p>
                ) : null}
              </div>

              <div className="apple-surface-card home-directory-group airport-discovery-topic">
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
              </div>
            </section>
          ))}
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

function HubShowcaseCard({ airport, locale, t, onOpen, onPrefetch }) {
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
      className="home-hub-card apple-surface-card group"
      onClick={() => onOpen(airport)}
      {...prefetchHandlers}
    >
      <div className="home-hub-card__top">
        <div className="home-hub-card__codes">
          <span className="home-hub-card__iata">{code}</span>
          {icao && icao !== code ? (
            <span className="home-hub-card__icao">{icao}</span>
          ) : null}
        </div>
        <ArrowUpRight className="home-hub-card__arrow" aria-hidden="true" />
      </div>

      <div className="home-hub-card__copy">
        <span className="home-hub-card__name">{name}</span>
        {subtitle ? (
          <span className="home-hub-card__sub">{subtitle}</span>
        ) : null}
      </div>

      <div className="home-hub-card__footer">
        <span className="home-hub-card__tag">{discoveryTag}</span>
        {coords ? (
          <span className="home-hub-card__coords">{coords}</span>
        ) : null}
      </div>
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
