import { memo, useEffect, useMemo, useState } from "react";
import {
  ArrowUpDown,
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
  Gauge,
  Moon,
  Navigation2,
  Plane,
  Sun,
  X,
} from "lucide-react";
import { Glass } from "glisse";
import AnimatedNumber from "@/components/ui/AnimatedNumber";
import { HEADING_DIGITS, headingTrend } from "@/components/ui/numberText";
import { useI18n } from "@/features/app-shell/i18n/useI18n";
import { useUnitPreferences } from "@/features/app-shell/unitPreferences/UnitPreferencesProvider";
import { useReverseGeocode } from "@/hooks/useReverseGeocode";
import { useLocalWeather } from "@/hooks/useLocalWeather";
import { useStablePlaceWeatherCoords } from "@/hooks/useStablePlaceWeatherCoords";
import { useAirportTimeComparison } from "@/hooks/useAirportLocalTime";
import {
  resolveMobilePrimaryPillSummary,
  resolveNearMePillMotion,
  unwrapHeadingRotation,
  type MobilePrimaryPillMode,
} from "@/features/airport/explorer/mobileSecondaryViewModel";
import {
  convertTemperatureFromC,
  defaultGroundSpeedUnit,
  temperatureUnitLabel,
} from "@/utils/units";
import { weatherGlyphKey } from "@/features/weather/weatherDisplayModel";
import { airportDisplayName } from "@/utils/airport";
import { useStatusIslandMorph } from "./useStatusIslandMorph";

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
  registration?: string;
  icao24?: string;
  speedLabel?: string;
  verticalSpeedLabel?: string;
  headingLabel?: string;
  phaseLabel?: string;
  selfSpeedMps?: number | null;
  selfHeadingDeg?: number | null;
};

function MobilePrimaryContextPill({
  mode = "airport",
  open = false,
  onOpen: _onOpen,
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
  metarRaw: _metarRaw = "",
  frequenciesCount = 0,
  spotsCount = 0,
  feedStatus: _feedStatus = "live",
  callsign = "",
  routeLabel = "",
  typeLabel = "",
  altitudeLabel = "",
  airlineIconUrl = "",
  registration = "",
  icao24 = "",
  speedLabel = "",
  verticalSpeedLabel = "",
  headingLabel = "",
  phaseLabel = "",
  selfSpeedMps = null,
  selfHeadingDeg = null,
}: MobilePrimaryContextPillProps) {
  const { locale, t } = useI18n();
  const { preferences: units } = useUnitPreferences();
  const nearMe = mode === "nearMe";
  const isFlight = mode === "flight";
  const supportsWeather = mode === "airport" || mode === "nearMe";

  const island = useStatusIslandMorph();
  const { collapse: collapseCard, dismiss: dismissCard } = island;

  const placeWeatherCoords = useStablePlaceWeatherCoords(
    placeLat ?? lat,
    placeLon ?? lon,
    { enabled: nearMe, language: locale },
  );
  const weatherLat = supportsWeather ? (nearMe ? placeWeatherCoords.lat : lat) : null;
  const weatherLon = supportsWeather ? (nearMe ? placeWeatherCoords.lon : lon) : null;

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

  // Collapse expanded status card if the bottom sheet opens or route changes
  useEffect(() => {
    if (open) collapseCard();
  }, [collapseCard, open]);

  useEffect(() => {
    dismissCard();
  }, [dismissCard, icao, callsign, mode]);

  useEffect(() => {
    if (!island.expanded) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") collapseCard();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [collapseCard, island.expanded]);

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
  const flightCategory = String(metar?.flightCategory || "").trim();
  const nearMeMotion = resolveNearMePillMotion({
    speedMps: selfSpeedMps,
    headingDeg: selfHeadingDeg,
    speedUnit: defaultGroundSpeedUnit(units),
  });
  const [headingRotation, setHeadingRotation] = useState<number | null>(null);
  const nextHeadingRotation = unwrapHeadingRotation(
    headingRotation,
    nearMeMotion.headingDeg,
  );
  if (nextHeadingRotation !== headingRotation) setHeadingRotation(nextHeadingRotation);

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

  const elevationDisplay =
    elevationFt != null && Number.isFinite(Number(elevationFt))
      ? `${Math.round(Number(elevationFt)).toLocaleString()} ft`
      : null;

  const airportDetailsLine = useMemo(() => {
    const parts: string[] = [];
    if (frequenciesCount > 0) {
      parts.push(`${frequenciesCount} ATC`);
    }
    if (spotsCount > 0) {
      parts.push(locale.startsWith("zh") ? `${spotsCount} 机位` : `${spotsCount} spots`);
    }
    return parts.join(" · ") || "—";
  }, [frequenciesCount, locale, spotsCount]);

  const normalizedReg = String(registration || "").trim().toUpperCase();
  const normalizedHex = String(icao24 || "").trim().toUpperCase();
  const flightSecondaryId =
    normalizedReg && normalizedReg !== summary.code
      ? normalizedReg
      : normalizedHex && normalizedHex !== summary.code
        ? normalizedHex
        : "";
  const flightSubtitleLine = [routeLabel, typeLabel].filter(Boolean).join(" · ");

  const statusCard = island.mounted ? (
    <>
      <div
        ref={island.backdropRef}
        className="mobile-status-card-backdrop"
        aria-hidden="true"
        onClick={collapseCard}
      />
      <div className="mobile-primary-pill-anchor mobile-primary-pill-anchor--expanded">
        <Glass
          ref={island.cardRef}
          variant="regular"
          role="dialog"
          aria-label={isFlight ? summary.code : fullAirportName}
          data-ui="mobile-status-card"
          className="mobile-status-card"
        >
          {isFlight ? (
            <>
              <div className="mobile-status-card__header">
                <div className="mobile-status-card__identity">
                  <div className="mobile-status-card__code-row">
                    {airlineIconUrl ? (
                      <img
                        src={airlineIconUrl}
                        alt=""
                        className="mobile-primary-pill__airline-logo"
                        loading="lazy"
                        decoding="async"
                      />
                    ) : null}
                    <span className="mobile-status-card__code notranslate" translate="no">
                      {summary.code}
                    </span>
                    {flightSecondaryId ? (
                      <span className="mobile-status-card__icao notranslate" translate="no">
                        {flightSecondaryId}
                      </span>
                    ) : null}
                    {phaseLabel ? (
                      <span className="mobile-status-card__rule">
                        {phaseLabel}
                      </span>
                    ) : null}
                  </div>
                  {flightSubtitleLine ? (
                    <div className="mobile-status-card__name">
                      {flightSubtitleLine}
                    </div>
                  ) : null}
                </div>
                <button
                  type="button"
                  className="mobile-status-card__close"
                  aria-label={t("app.close")}
                  onClick={collapseCard}
                >
                  <X size={15} strokeWidth={2.2} aria-hidden="true" />
                </button>
              </div>

              <div className="mobile-status-card__strip">
                <div className="mobile-status-card__stat">
                  <span className="mobile-status-card__stat-label">
                    <Plane size={12} strokeWidth={1.9} aria-hidden="true" />
                    <span>{locale.startsWith("zh") ? "高度" : "Alt"}</span>
                  </span>
                  <div className="mobile-status-card__stat-value notranslate tabular-nums" translate="no">
                    <AnimatedNumber value={altitudeLabel || "—"} />
                  </div>
                </div>

                <div className="mobile-status-card__stat">
                  <span className="mobile-status-card__stat-label">
                    <Gauge size={12} strokeWidth={1.9} aria-hidden="true" />
                    <span>{locale.startsWith("zh") ? "地速" : "Speed"}</span>
                  </span>
                  <div className="mobile-status-card__stat-value notranslate tabular-nums" translate="no">
                    <AnimatedNumber value={speedLabel || "—"} />
                  </div>
                </div>

                <div className="mobile-status-card__stat">
                  <span className="mobile-status-card__stat-label">
                    <ArrowUpDown size={12} strokeWidth={1.9} aria-hidden="true" />
                    <span>{locale.startsWith("zh") ? "升降" : "V/S"}</span>
                  </span>
                  <div className="mobile-status-card__stat-value notranslate tabular-nums" translate="no">
                    <AnimatedNumber value={verticalSpeedLabel || "—"} />
                  </div>
                </div>

                <div className="mobile-status-card__stat">
                  <span className="mobile-status-card__stat-label">
                    <Compass size={12} strokeWidth={1.9} aria-hidden="true" />
                    <span>{locale.startsWith("zh") ? "航向" : "Hdg"}</span>
                  </span>
                  <div className="mobile-status-card__stat-value notranslate tabular-nums" translate="no">
                    <AnimatedNumber value={headingLabel || "—"} />
                  </div>
                </div>
              </div>
            </>
          ) : (
            <>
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
                  <div className="mobile-status-card__name">
                    {fullAirportName}
                    {locationLine ? " · " : ""}
                    {locationLine && nearMe ? (
                      <span className="notranslate tabular-nums" translate="no">
                        <AnimatedNumber value={locationLine} />
                      </span>
                    ) : (
                      locationLine
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  className="mobile-status-card__close"
                  aria-label={t("app.close")}
                  onClick={collapseCard}
                >
                  <X size={15} strokeWidth={2.2} aria-hidden="true" />
                </button>
              </div>

              <div className="mobile-status-card__strip">
                <div className="mobile-status-card__stat">
                  <span className="mobile-status-card__stat-label">
                    <Plane size={12} strokeWidth={1.9} aria-hidden="true" />
                    <span>{locale.startsWith("zh") ? "航班" : "Flights"}</span>
                  </span>
                  <div className="mobile-status-card__stat-value tabular-nums">
                    <AnimatedNumber value={summary.count ?? 0} />
                  </div>
                </div>

                <div className="mobile-status-card__stat">
                  <span className="mobile-status-card__stat-label">
                    <WeatherIcon glyph={weatherGlyph} size={12} />
                    <span>{locale.startsWith("zh") ? "天气" : "Weather"}</span>
                  </span>
                  <div className="mobile-status-card__stat-value notranslate tabular-nums" translate="no">
                    <AnimatedNumber value={tempFullDisplay} />
                  </div>
                </div>

                <div className="mobile-status-card__stat">
                  <span className="mobile-status-card__stat-label">
                    <Clock3 size={12} strokeWidth={1.9} aria-hidden="true" />
                    <span>{locale.startsWith("zh") ? "时间" : "Local"}</span>
                  </span>
                  <div className="mobile-status-card__stat-value notranslate tabular-nums" translate="no">
                    <AnimatedNumber value={airportClock?.value || "—"} />
                  </div>
                </div>

                {nearMe ? (
                  <div className="mobile-status-card__stat">
                    <span className="mobile-status-card__stat-label">
                      <Gauge size={12} strokeWidth={1.9} aria-hidden="true" />
                      <span>{t("sidebar.speed")}</span>
                    </span>
                    <div className="mobile-status-card__stat-value notranslate tabular-nums" translate="no">
                      <AnimatedNumber value={nearMeMotion.speed || "—"} />
                    </div>
                  </div>
                ) : (
                  <div className="mobile-status-card__stat">
                    <span className="mobile-status-card__stat-label">
                      <Compass size={12} strokeWidth={1.9} aria-hidden="true" />
                      <span>{locale.startsWith("zh") ? "标高" : "Elev"}</span>
                    </span>
                    <div className="mobile-status-card__stat-value notranslate tabular-nums" translate="no">
                      {elevationDisplay || airportDetailsLine}
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </Glass>
      </div>
    </>
  ) : null;

  return (
    <>
      {statusCard}
      <div
        className="mobile-primary-pill-anchor"
        data-island={island.mounted ? "open" : undefined}
      >
        <Glass
          ref={island.pillRef}
          interactive
          variant="regular"
          role="button"
          tabIndex={0}
          data-ui="mobile-primary-pill"
          data-pill-mode={mode}
          aria-haspopup="dialog"
          aria-expanded={island.expanded}
          aria-label={ariaLabel}
          onClick={island.toggle}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              island.toggle();
            }
          }}
          className="mobile-primary-pill"
        >
          {isFlight && airlineIconUrl ? (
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

          {nearMe ? (
            <>
              <span className="mobile-primary-pill__dot" aria-hidden="true">
                ·
              </span>
              <span
                className="mobile-primary-pill__metric notranslate tabular-nums"
                translate="no"
                aria-label={`${t("sidebar.speed")} ${nearMeMotion.speed || "—"}`}
              >
                <Gauge size={13} strokeWidth={2} aria-hidden="true" />
                <AnimatedNumber value={nearMeMotion.speed || "—"} />
              </span>
              <span className="mobile-primary-pill__dot" aria-hidden="true">
                ·
              </span>
              <span
                className="mobile-primary-pill__metric notranslate tabular-nums"
                translate="no"
                aria-label={`${t("sidebar.heading")} ${nearMeMotion.heading || "—"}`}
              >
                {nearMeMotion.headingDeg != null ? (
                  <Navigation2
                    size={12}
                    strokeWidth={2.2}
                    aria-hidden="true"
                    className="mobile-primary-pill__heading-arrow"
                    style={{ transform: `rotate(${headingRotation ?? nearMeMotion.headingDeg}deg)` }}
                  />
                ) : (
                  <Compass size={13} strokeWidth={2} aria-hidden="true" />
                )}
                <AnimatedNumber
                  value={nearMeMotion.heading || "—"}
                  trend={headingTrend}
                  digits={HEADING_DIGITS}
                />
              </span>
            </>
          ) : summary.count != null ? (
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

          {!nearMe && supportsWeather && (tempDisplay || flightCategory) ? (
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
        </Glass>
      </div>
    </>
  );
}

export default memo(MobilePrimaryContextPill);
