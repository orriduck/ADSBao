import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronUp,
  Clock3,
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudMoon,
  CloudRain,
  CloudSnow,
  CloudSun,
  Compass,
  Moon,
  Plane,
  Sun,
  X,
} from "lucide-react";
import { Glass } from "glisse";
import AnimatedNumber from "@/components/ui/AnimatedNumber";
import FlightRadar24Link from "@/components/sidebar/FlightRadar24Link";
import { useI18n } from "@/features/app-shell/i18n/useI18n";
import { useUnitPreferences } from "@/features/app-shell/unitPreferences/UnitPreferencesProvider";
import { useReverseGeocode } from "@/hooks/useReverseGeocode";
import { useLocalWeather } from "@/hooks/useLocalWeather";
import { useAirportTimeComparison } from "@/hooks/useAirportLocalTime";
import {
  resolveMobilePrimaryPillSummary,
  type MobilePrimaryPillMode,
} from "@/features/airport/explorer/mobileSecondaryViewModel";
import {
  convertTemperatureFromC,
  temperatureUnitLabel,
} from "@/utils/units";
import { weatherGlyphKey } from "@/features/weather/weatherDisplayModel";
import { getWeatherConditionKey } from "@/features/weather/weatherModel";
import { airportDisplayName } from "@/utils/airport";

const LONG_PRESS_MS = 320;
const MOVE_CANCEL_PX = 10;

const WEATHER_GLYPHS = {
  sun: Sun,
  moon: Moon,
  cloudSun: CloudSun,
  cloudMoon: CloudMoon,
  cloud: Cloud,
  fog: CloudFog,
  drizzle: CloudDrizzle,
  rain: CloudRain,
  snow: CloudSnow,
  thunder: CloudLightning,
};

function WeatherIcon({
  glyph,
  size = 14,
}: {
  glyph: keyof typeof WEATHER_GLYPHS;
  size?: number;
}) {
  const Icon = WEATHER_GLYPHS[glyph] || Cloud;
  return <Icon size={size} strokeWidth={1.9} aria-hidden="true" />;
}

type MobilePrimaryContextPillProps = {
  mode?: MobilePrimaryPillMode;
  open?: boolean;
  onOpen: () => void;
  icao?: string;
  iata?: string;
  name?: string;
  localizedName?: string;
  city?: string;
  country?: string;
  elevationFt?: number | null;
  lat?: number | null;
  lon?: number | null;
  placeLat?: number | null;
  placeLon?: number | null;
  aircraftCount?: number | null;
  metar?: Record<string, any> | null;
  metarRaw?: string;
  frequenciesCount?: number;
  spotsCount?: number;
  feedStatus?: string;
  callsign?: string;
  routeLabel?: string;
  typeLabel?: string;
  altitudeLabel?: string;
  airlineIconUrl?: string;
};

function MobilePrimaryContextPill({
  mode = "airport",
  open = false,
  onOpen,
  icao = "",
  iata = "",
  name = "",
  localizedName = "",
  city = "",
  country = "",
  elevationFt = null,
  lat = null,
  lon = null,
  placeLat = null,
  placeLon = null,
  aircraftCount = 0,
  metar = null,
  metarRaw = "",
  frequenciesCount = 0,
  spotsCount = 0,
  feedStatus = "live",
  callsign = "",
  routeLabel = "",
  typeLabel = "",
  altitudeLabel = "",
  airlineIconUrl = "",
}: MobilePrimaryContextPillProps) {
  const { locale, t } = useI18n();
  const { preferences: units } = useUnitPreferences();
  const nearMe = mode === "nearMe";
  const supportsStatusCard = mode === "airport" || mode === "nearMe";

  const [cardExpanded, setCardExpanded] = useState(false);
  const [pressing, setPressing] = useState(false);
  const longPressTimerRef = useRef<number | null>(null);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const longPressTriggeredRef = useRef(false);

  const weatherLat = supportsStatusCard ? (nearMe ? placeLat ?? lat : lat) : null;
  const weatherLon = supportsStatusCard ? (nearMe ? placeLon ?? lon : lon) : null;

  const { data: place } = useReverseGeocode(
    nearMe ? (placeLat ?? lat) : null,
    nearMe ? (placeLon ?? lon) : null,
    locale,
  );
  const { weather: localWeather } = useLocalWeather(weatherLat, weatherLon);
  const { airport: airportClock } = useAirportTimeComparison(
    localWeather?.timezone || "",
    locale,
  );

  const clearLongPressTimer = useCallback(() => {
    if (longPressTimerRef.current != null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    setPressing(false);
  }, []);

  useEffect(() => clearLongPressTimer, [clearLongPressTimer]);

  // Collapse expanded status card if the bottom sheet opens or route changes
  useEffect(() => {
    if (open) setCardExpanded(false);
  }, [open]);

  useEffect(() => {
    setCardExpanded(false);
  }, [icao, mode]);

  useEffect(() => {
    if (!cardExpanded) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setCardExpanded(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [cardExpanded]);

  const nearMeBadge =
    nearMe && (place?.city || place?.county)
      ? place.city || place.county
      : t("sidebar.nearMeBadge");
  const nearMeTitle =
    nearMe && place?.state ? place.state : t("sidebar.nearMeTitle");

  const summary = useMemo(
    () =>
      resolveMobilePrimaryPillSummary({
        mode,
        icao,
        iata,
        name,
        localizedName,
        city,
        locale,
        aircraftCount,
        nearMeBadge,
        nearMeTitle,
        callsign,
        routeLabel,
        typeLabel,
        altitudeLabel,
      }),
    [
      aircraftCount,
      altitudeLabel,
      callsign,
      city,
      iata,
      icao,
      locale,
      localizedName,
      mode,
      name,
      nearMeBadge,
      nearMeTitle,
      routeLabel,
      typeLabel,
    ],
  );

  const weatherGlyph = weatherGlyphKey(
    localWeather?.weatherCode,
    localWeather?.isDay !== false,
  ) as keyof typeof WEATHER_GLYPHS;
  const tempDisplay =
    localWeather?.temperatureC != null
      ? `${Math.round(convertTemperatureFromC(localWeather.temperatureC, units.temperature))}°`
      : null;
  const tempFullDisplay =
    localWeather?.temperatureC != null
      ? `${Math.round(convertTemperatureFromC(localWeather.temperatureC, units.temperature))}${temperatureUnitLabel(units.temperature)}`
      : "—";
  const weatherCondition = localWeather
    ? t(getWeatherConditionKey(localWeather.weatherCode))
    : "";
  const flightCategory = String(metar?.flightCategory || "").trim();

  const fullAirportName = useMemo(() => {
    if (nearMe) {
      return [place?.city || place?.county, place?.state]
        .filter(Boolean)
        .join(", ") || t("sidebar.nearMeTitle");
    }
    return (
      airportDisplayName({ icao, iata, name, localizedName }, locale) ||
      summary.subtitle ||
      summary.code
    );
  }, [
    iata,
    icao,
    locale,
    localizedName,
    name,
    nearMe,
    place?.city,
    place?.county,
    place?.state,
    summary.code,
    summary.subtitle,
    t,
  ]);

  const locationLine = useMemo(() => {
    if (nearMe) {
      return lat != null && lon != null
        ? `${Number(lat).toFixed(3)}°, ${Number(lon).toFixed(3)}°`
        : "";
    }
    return [city, country].filter(Boolean).join(", ");
  }, [city, country, lat, lon, nearMe]);

  const normalizedIcao = String(icao || "").trim().toUpperCase();

  const ariaLabel =
    mode === "flight"
      ? t("sidebar.mobileFlightPillOpenAria", { callsign: summary.code })
      : mode === "nearMe"
        ? t("sidebar.mobileNearMePillOpenAria")
        : t("sidebar.mobilePillOpenAria", {
            name: [summary.code, summary.subtitle].filter(Boolean).join(" "),
          });

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!supportsStatusCard || cardExpanded) return;
    if (event.button !== 0 && event.pointerType === "mouse") return;
    longPressTriggeredRef.current = false;
    pointerStartRef.current = { x: event.clientX, y: event.clientY };
    setPressing(true);
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTriggeredRef.current = true;
      setPressing(false);
      setCardExpanded(true);
      if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
        navigator.vibrate(10);
      }
    }, LONG_PRESS_MS);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!pointerStartRef.current || longPressTimerRef.current == null) return;
    const dx = event.clientX - pointerStartRef.current.x;
    const dy = event.clientY - pointerStartRef.current.y;
    if (Math.hypot(dx, dy) > MOVE_CANCEL_PX) {
      clearLongPressTimer();
      pointerStartRef.current = null;
    }
  };

  const handlePointerUpOrCancel = () => {
    clearLongPressTimer();
    pointerStartRef.current = null;
  };

  const handlePillClick = () => {
    if (longPressTriggeredRef.current) {
      longPressTriggeredRef.current = false;
      return;
    }
    if (mode === "flight") {
      onOpen();
    }
  };

  const elevationDisplay =
    elevationFt != null && Number.isFinite(Number(elevationFt))
      ? `${Math.round(Number(elevationFt)).toLocaleString()} ft`
      : null;

  const airportDetailsLine = useMemo(() => {
    if (nearMe) {
      return `${spotsCount} ${locale.startsWith("zh") ? "个拍机点" : "spots"}`;
    }
    const parts: string[] = [];
    if (frequenciesCount > 0) {
      parts.push(`${frequenciesCount} ATC`);
    }
    if (spotsCount > 0) {
      parts.push(locale.startsWith("zh") ? `${spotsCount} 机位` : `${spotsCount} spots`);
    }
    return parts.join(" · ") || "—";
  }, [frequenciesCount, locale, nearMe, spotsCount]);

  if (cardExpanded && supportsStatusCard) {
    return (
      <>
        <div
          className="mobile-status-card-backdrop"
          aria-hidden="true"
          onClick={() => setCardExpanded(false)}
        />
        <div className="mobile-primary-pill-anchor mobile-primary-pill-anchor--expanded">
          <Glass
            variant="regular"
            role="dialog"
            aria-label={fullAirportName}
            data-ui="mobile-status-card"
            className="mobile-status-card"
          >
            <div className="mobile-status-card__header">
              <div className="mobile-status-card__identity">
                <div className="mobile-status-card__code-row">
                  <span className="mobile-status-card__code notranslate" translate="no">
                    {summary.code}
                  </span>
                  {normalizedIcao && normalizedIcao !== summary.code ? (
                    <span className="mobile-status-card__icao notranslate" translate="no">
                      {normalizedIcao}
                    </span>
                  ) : null}
                  {flightCategory ? (
                    <span className="mobile-status-card__rule notranslate" translate="no">
                      {flightCategory}
                    </span>
                  ) : null}
                </div>
                <div className="mobile-status-card__name">{fullAirportName}</div>
                {locationLine ? (
                  <div className="mobile-status-card__location">{locationLine}</div>
                ) : null}
              </div>
              <button
                type="button"
                className="mobile-status-card__close"
                aria-label={t("app.close")}
                onClick={() => setCardExpanded(false)}
              >
                <X size={16} strokeWidth={2.2} aria-hidden="true" />
              </button>
            </div>

            <div className="mobile-status-card__grid">
              <div className="mobile-status-card__tile">
                <span className="mobile-status-card__tile-label">
                  <Plane size={13} strokeWidth={1.9} aria-hidden="true" />
                  <span>{locale.startsWith("zh") ? "空域航班" : "Airspace"}</span>
                </span>
                <div className="mobile-status-card__tile-value tabular-nums">
                  <AnimatedNumber value={summary.count ?? 0} />
                </div>
                <div className="mobile-status-card__tile-sub">
                  {feedStatus === "live"
                    ? locale.startsWith("zh")
                      ? "实时接收中"
                      : "Live ADS-B"
                    : feedStatus}
                </div>
              </div>

              <div className="mobile-status-card__tile">
                <span className="mobile-status-card__tile-label">
                  <WeatherIcon glyph={weatherGlyph} size={13} />
                  <span>{locale.startsWith("zh") ? "天气" : "Weather"}</span>
                </span>
                <div className="mobile-status-card__tile-value notranslate tabular-nums" translate="no">
                  <AnimatedNumber value={tempFullDisplay} />
                </div>
                <div className="mobile-status-card__tile-sub">
                  {weatherCondition || flightCategory || "—"}
                </div>
              </div>

              <div className="mobile-status-card__tile">
                <span className="mobile-status-card__tile-label">
                  <Clock3 size={13} strokeWidth={1.9} aria-hidden="true" />
                  <span>{locale.startsWith("zh") ? "当地时间" : "Local time"}</span>
                </span>
                <div className="mobile-status-card__tile-value notranslate tabular-nums" translate="no">
                  <AnimatedNumber value={airportClock?.value || "—"} />
                </div>
                <div className="mobile-status-card__tile-sub">
                  {airportClock?.zone || airportClock?.date || "—"}
                </div>
              </div>

              <div className="mobile-status-card__tile">
                <span className="mobile-status-card__tile-label">
                  <Compass size={13} strokeWidth={1.9} aria-hidden="true" />
                  <span>{locale.startsWith("zh") ? "机场信息" : "Airport"}</span>
                </span>
                <div className="mobile-status-card__tile-value notranslate tabular-nums" translate="no">
                  {elevationDisplay || (lat != null && lon != null ? `${Number(lat).toFixed(2)}°` : "—")}
                </div>
                <div className="mobile-status-card__tile-sub">
                  {airportDetailsLine}
                </div>
              </div>
            </div>

            {metarRaw ? (
              <div className="mobile-status-card__metar">
                <code className="notranslate" translate="no">
                  {metarRaw}
                </code>
              </div>
            ) : null}

            {normalizedIcao ? (
              <div className="mobile-status-card__links">
                <FlightRadar24Link
                  identifier={normalizedIcao}
                  subject="airport"
                  flightAwareHref={`https://www.flightaware.com/live/airport/${encodeURIComponent(normalizedIcao)}`}
                  flightRadarHref={`https://www.flightradar24.com/airport/${encodeURIComponent(normalizedIcao.toLowerCase())}`}
                />
              </div>
            ) : null}
          </Glass>
        </div>
      </>
    );
  }

  return (
    <div className="mobile-primary-pill-anchor">
      <Glass
        interactive
        variant="regular"
        role="button"
        tabIndex={0}
        data-ui="mobile-primary-pill"
        data-pill-mode={mode}
        data-pressing={pressing ? "true" : undefined}
        aria-haspopup="dialog"
        aria-expanded={supportsStatusCard ? cardExpanded : open}
        aria-label={ariaLabel}
        onClick={handlePillClick}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUpOrCancel}
        onPointerCancel={handlePointerUpOrCancel}
        onPointerLeave={handlePointerUpOrCancel}
        onContextMenu={
          supportsStatusCard ? (event) => event.preventDefault() : undefined
        }
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            if (supportsStatusCard) {
              setCardExpanded((prev) => !prev);
            } else {
              onOpen();
            }
          }
        }}
        className="mobile-primary-pill"
      >
        {mode === "flight" && airlineIconUrl ? (
          <img
            src={airlineIconUrl}
            alt=""
            className="mobile-primary-pill__airline-logo"
            loading="lazy"
            decoding="async"
          />
        ) : null}

        <span
          className="mobile-primary-pill__code notranslate"
          translate="no"
        >
          {summary.code}
        </span>

        {summary.subtitle ? (
          <>
            <span className="mobile-primary-pill__dot" aria-hidden="true">
              ·
            </span>
            <span className="mobile-primary-pill__subtitle">
              {summary.subtitle}
            </span>
          </>
        ) : null}

        {summary.count != null ? (
          <>
            <span className="mobile-primary-pill__dot" aria-hidden="true">
              ·
            </span>
            <span className="mobile-primary-pill__count tabular-nums">
              <Plane size={13} strokeWidth={2} aria-hidden="true" />
              <AnimatedNumber value={summary.count} />
            </span>
          </>
        ) : summary.trailingMetric ? (
          <>
            <span className="mobile-primary-pill__dot" aria-hidden="true">
              ·
            </span>
            <span
              className="mobile-primary-pill__metric notranslate tabular-nums"
              translate="no"
            >
              {summary.trailingMetric}
            </span>
          </>
        ) : null}

        {supportsStatusCard && (tempDisplay || flightCategory) ? (
          <>
            <span className="mobile-primary-pill__dot" aria-hidden="true">
              ·
            </span>
            <span
              className="mobile-primary-pill__weather notranslate tabular-nums"
              translate="no"
            >
              <WeatherIcon glyph={weatherGlyph} size={14} />
              {tempDisplay ? <AnimatedNumber value={tempDisplay} /> : null}
              {!tempDisplay && flightCategory ? flightCategory : null}
            </span>
          </>
        ) : null}

        {mode === "flight" ? (
          <span className="mobile-primary-pill__affordance" aria-hidden="true">
            <ChevronUp size={20} strokeWidth={2.1} />
          </span>
        ) : null}
      </Glass>
    </div>
  );
}

export default memo(MobilePrimaryContextPill);
