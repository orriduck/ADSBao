import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudMoon,
  CloudRain,
  CloudSnow,
  CloudSun,
  Droplets,
  Eye,
  Gauge,
  Moon,
  Sun,
  Thermometer,
  Wind,
} from "lucide-react";
import WayfindingMetric from "@/components/ui/WayfindingMetric";
import AnimatedNumber from "@/components/ui/AnimatedNumber";
import { useI18n } from "@/hooks/useI18n";
import { useUnitPreferences } from "@/providers/UnitPreferencesProvider";
import {
  convertTemperatureFromC,
  temperatureUnitLabel,
} from "@/utils/units";
import { FLIGHT_RULES } from "@/config/weather";
import {
  describeCeilingKey,
  getCeilingFeet,
  getMetarTokens,
  getWeatherConditionKey,
  toNumber,
} from "@/models/weather/weatherModel";
import {
  FLIGHT_RULE_SEQUENCE,
  ceilingCode,
  relativeHumidity,
  temperatureRangePct,
  temperatureTrendKey,
  upcomingPrecip,
  uvLevelKey,
  weatherGlyphKey,
} from "@/models/weather/weatherDisplayModel";
import type {
  RunwayWindEntry,
  RunwayWindSummary,
} from "@/models/airport/runwayWindModel";

const GLYPHS = {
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

// Two audiences, two densities, one card grammar. Each view leads with a
// single hero card (flight-rules category for METAR, the temperature scale
// for Local) over a quiet decoded metric area. Flight-rule severity stays
// neutral so the sage temperature scale never implies safe flying weather.
export default function WeatherBriefingStack({
  metar = null,
  metarRaw = "",
  metarLoading = false,
  runwayWind = null,
  localWeather = null,
  localWeatherLoading = false,
  view = "local",
}: {
  metar?: Record<string, any> | null;
  metarRaw?: string;
  metarLoading?: boolean;
  runwayWind?: RunwayWindSummary | null;
  localWeather?: Record<string, any> | null;
  localWeatherLoading?: boolean;
  view?: string;
}) {
  const { t } = useI18n();
  const { preferences: units } = useUnitPreferences();

  return (
    <div className="weather-briefing-stack pb-7">
      <div key={view} className="app-panel-transition flex flex-col">
        {view === "metar" ? (
          <MetarView
            metar={metar}
            metarRaw={metarRaw}
            metarLoading={metarLoading}
            runwayWind={runwayWind}
            t={t}
            units={units}
          />
        ) : (
          <LocalView
            local={localWeather}
            loading={localWeatherLoading}
            t={t}
            units={units}
          />
        )}
      </div>
    </div>
  );
}

// Shared weather hero. The visual system gives the icon an inset medallion;
// children own the real reading, caption and interpretation.
function HeroCard({ icon, children }) {
  return (
    <div className="weather-wayfinding-hero flex min-h-[132px] overflow-hidden border-b border-[var(--airport-wayfinding-divider)]">
      <span
        aria-hidden="true"
        className="flex w-[var(--airport-wayfinding-rail-width)] shrink-0 items-start justify-center bg-[var(--airport-wayfinding-neutral-rail)] pt-3 text-[var(--airport-wayfinding-neutral-rail-fg)] [&>svg]:size-4"
      >
        {icon}
      </span>
      <div className="min-w-0 flex-1 bg-[var(--airport-wayfinding-content)] px-4 py-5">
        {children}
      </div>
    </div>
  );
}

function MetricCell({ icon, label, value, unit = undefined }) {
  return <WayfindingMetric icon={icon} title={label} value={value} unit={unit} readOnly />;
}

function MetricGrid({ children }) {
  return (
    <div className="weather-wayfinding-grid grid grid-cols-2 gap-px bg-[var(--airport-wayfinding-divider)]">
      {children}
    </div>
  );
}

function WeatherGlyph({ glyph, ...props }) {
  const Icon = GLYPHS[glyph] || Cloud;
  return <Icon {...props} />;
}

// ── METAR view ──────────────────────────────────────────────────────────────
function MetarView({ metar, metarRaw, metarLoading, runwayWind, t, units }) {
  const category = metar?.flightCategory || null;
  const rules = category ? FLIGHT_RULES[category] : null;
  // Index of the current category in the VFR→LIFR scale; -1 when unknown.
  // Drives how far the progress bar fills.
  const level = FLIGHT_RULE_SEQUENCE.findIndex((item) => item === category);
  const label = rules
    ? t(rules.labelKey)
    : metarLoading
      ? t("weather.metarLoading")
      : t("weather.metarMissing");
  const context = rules ? t(rules.contextKey) : "";

  const dir = metar?.rawWvrb
    ? "VRB"
    : toNumber(metar?.rawWdir) != null
      ? `${Math.round(toNumber(metar.rawWdir))}°`
      : "—";
  const speed = toNumber(metar?.rawWspd);
  const windValue =
    speed == null ? dir : `${dir} ${Math.round(speed)}`;
  const visib = toNumber(metar?.rawVisib);
  // `vis` is the model's display string ("10 SM"); fall back to the numeric.
  const visValue =
    metar?.vis && metar.vis !== "-"
      ? metar.vis
      : visib == null
        ? "—"
        : `${visib} SM`;
  const ceil = metar ? ceilingCode(metar) : "—";
  const rawTemp = toNumber(metar?.rawTemp);
  const rawDew = toNumber(metar?.rawDewp);
  const tempDew =
    rawTemp == null
      ? "—"
      : `${degree(rawTemp, units)} / ${rawDew == null ? "—" : degree(rawDew, units)}`;
  const altim = toNumber(metar?.rawAltim);
  // AviationWeather reports `altim` in hPa (~1018); the cockpit/mock value is
  // inHg (~30.06). Convert when the magnitude reads as hPa.
  const altValue =
    altim == null ? "—" : (altim > 100 ? altim / 33.8639 : altim).toFixed(2);
  const humidity = relativeHumidity(rawTemp, rawDew);
  const humidityValue = humidity == null ? "—" : `${humidity}%`;

  const issued =
    getMetarTokens(metarRaw).find((tk) => tk.labelKey === "weather.metarToken.issued")
      ?.value || "";
  const ceilingFt = metar ? getCeilingFeet(metar) : null;
  const interpretation = t(describeCeilingKey(ceilingFt, visib));

  return (
    <>
      <HeroCard
        icon={category && level >= 0 ? <CloudFog /> : <Cloud />}
      >
        <div className="flex items-start justify-between gap-3 pr-7">
          <div className="min-w-0">
            <div className="text-[38px] leading-none tracking-[-0.03em] text-atc-text">
              {category || "—"}
            </div>
            <div className="mt-2 text-[13.5px] leading-snug text-atc-dim">
              {label}
            </div>
          </div>
        </div>
        {/* Progress bar — fills to the current category's level. */}
        <div className="mt-3.5 flex gap-1.5" aria-hidden="true">
          {FLIGHT_RULE_SEQUENCE.map((item, i) => {
            const on = level >= 0 && i <= level;
            return (
              <span
                key={item}
                className={`frule-seg${on ? " frule-seg--on" : ""}`}
                style={on ? { "--c": "var(--atc-text)", "--dl": `${0.5 + i * 0.08}s` } : undefined}
              />
            );
          })}
        </div>
        <div
          className="mt-2 flex justify-between text-[11px] [letter-spacing:0.04em]"
          aria-hidden="true"
        >
          {FLIGHT_RULE_SEQUENCE.map((item) => {
            const active = item === category;
            return (
              <span
                key={item}
                className={active ? "text-atc-text" : "opacity-35"}
              >
                {item}
              </span>
            );
          })}
        </div>
        {context ? (
          <p className="mt-3.5 text-[13px] leading-[1.48] text-atc-dim">
            {context}
          </p>
        ) : null}
      </HeroCard>

      <MetricGrid>
        <MetricCell icon={<Wind />} label={t("weather.wind")} value={windValue} />
        <MetricCell icon={<Eye />} label={t("weather.visibility")} value={visValue} />
        <MetricCell icon={<Cloud />} label={t("weather.ceiling")} value={ceil} />
        <MetricCell
          icon={<Thermometer />}
          label={`${t("weather.temp")} / ${t("weather.dew")}`}
          value={tempDew}
        />
        <MetricCell icon={<Gauge />} label={t("weather.altimeter")} value={altValue} />
        <MetricCell icon={<Droplets />} label={t("weather.humidity")} value={humidityValue} />
      </MetricGrid>

      <RunwayWindSection runwayWind={runwayWind} t={t} />

      <div className="weather-wayfinding-detail border-b border-[var(--airport-wayfinding-divider)] bg-[var(--airport-wayfinding-content)]">
        <div className="flex items-baseline justify-between gap-2">
          <span className="weather-wayfinding-detail__label">
            {t("weather.rawReport")}
          </span>
          {issued ? (
            <span className="notranslate font-mono text-[12px] text-atc-faint">
              {issued}
            </span>
          ) : null}
        </div>
        <code className="weather-wayfinding-raw notranslate">
          {metarRaw || t("weather.metarMissing")}
        </code>
      </div>

      <div className="weather-wayfinding-detail bg-[var(--airport-wayfinding-content)]">
        <div className="flex gap-8">
          <IconStat
            icon={<Cloud size={15} strokeWidth={1.8} />}
            label={t("weather.ceiling")}
            value={
              ceilingFt == null
                ? metar
                  ? "CLR"
                  : "—"
                : `${ceilingFt.toLocaleString()} ft`
            }
          />
          <IconStat
            icon={<Eye size={15} strokeWidth={1.8} />}
            label={t("weather.visibility")}
            value={visValue}
          />
        </div>
        <p className="mt-3 text-[13px] leading-[1.48] text-atc-dim">
          {interpretation}
        </p>
      </div>
    </>
  );
}

function RunwayWindSection({
  runwayWind,
  t,
}: {
  runwayWind: RunwayWindSummary | null;
  t: (key: string, params?: Record<string, unknown>) => string;
}) {
  if (!runwayWind || runwayWind.status === "unavailable") return null;

  const basisLabel =
    runwayWind.status === "steady"
      ? runwayWind.basis === "active"
        ? t("weather.runwayWindActive")
        : t("weather.runwayWindFavored")
      : null;

  return (
    <div className="weather-wayfinding-detail border-b border-[var(--airport-wayfinding-divider)] bg-[var(--airport-wayfinding-content)]">
      <div className="flex items-baseline justify-between gap-2">
        <span className="weather-wayfinding-detail__label">
          {t("weather.runwayWind")}
        </span>
        {basisLabel ? (
          <span className="text-[11px] text-atc-faint">{basisLabel}</span>
        ) : null}
      </div>

      {runwayWind.status === "calm" ? (
        <p className="mt-2 text-[12.5px] text-atc-dim">
          {t("weather.runwayWindCalm")}
        </p>
      ) : runwayWind.status === "variable" ? (
        <p className="mt-2 text-[12.5px] tabular-nums text-atc-dim">
          {runwayWind.windGustKt != null
            ? t("weather.runwayWindVariableGust", {
                speed: Math.round(runwayWind.windSpeedKt),
                gust: Math.round(runwayWind.windGustKt),
              })
            : t("weather.runwayWindVariable", {
                speed: Math.round(runwayWind.windSpeedKt),
              })}
        </p>
      ) : (
        <ul className="mt-2.5 flex flex-col divide-y divide-[var(--airport-wayfinding-divider)]">
          {runwayWind.entries.map((entry) => (
            <RunwayWindRow key={entry.key} entry={entry} t={t} />
          ))}
        </ul>
      )}
    </div>
  );
}

function RunwayWindRow({
  entry,
  t,
}: {
  entry: RunwayWindEntry;
  t: (key: string, params?: Record<string, unknown>) => string;
}) {
  const isTailwind = entry.headwindKt < 0;
  const alongKt = Math.abs(entry.headwindKt);
  const alongGustKt =
    entry.gustHeadwindKt !== null &&
    Math.abs(entry.gustHeadwindKt) > alongKt &&
    (entry.headwindKt === 0 || Math.sign(entry.gustHeadwindKt) === Math.sign(entry.headwindKt))
      ? Math.abs(entry.gustHeadwindKt)
      : null;
  const alongLabel = isTailwind ? t("weather.tailwind") : t("weather.headwind");
  const alongValue =
    alongGustKt != null ? `${alongKt}G${alongGustKt}` : `${alongKt}`;

  const crossGustKt =
    entry.gustCrosswindKt !== null && entry.gustCrosswindKt > entry.crosswindKt
      ? entry.gustCrosswindKt
      : null;
  const crossValue =
    crossGustKt != null
      ? `${entry.crosswindKt}G${crossGustKt}`
      : `${entry.crosswindKt}`;
  const sideLabel =
    entry.crosswindSide === "L"
      ? t("weather.crosswindLeft")
      : entry.crosswindSide === "R"
        ? t("weather.crosswindRight")
        : "";

  return (
    <li className="flex items-center justify-between gap-2.5 py-2 first:pt-0 last:pb-0">
      <div className="flex min-w-0 items-center gap-2">
        <span className="notranslate inline-flex min-w-[44px] items-center justify-center gap-1 rounded-[5px] border border-[var(--airport-wayfinding-divider)] px-1.5 py-0.5 font-mono text-[11.5px] tracking-[0.02em] text-atc-text">
          {entry.active ? (
            <span
              className="size-1.5 rounded-full bg-atc-text opacity-75"
              aria-hidden="true"
            />
          ) : null}
          {entry.ident}
        </span>
        <span
          className="inline-flex size-4 shrink-0 items-center justify-center text-atc-dim"
          aria-hidden="true"
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 14 14"
            fill="none"
            style={{
              transform: `rotate(${Math.round(entry.relativeWindDeg + 180)}deg)`,
            }}
          >
            <path
              d="M7 11.5V2.5M7 2.5L4.25 5.25M7 2.5L9.75 5.25"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
      </div>

      <div className="notranslate flex shrink-0 items-baseline gap-3 font-mono text-[12px] tabular-nums">
        <span className="text-atc-text">
          <span className="mr-1 font-sans text-[11px] text-atc-faint">
            {alongLabel}
          </span>
          {alongValue}
          <span className="ml-0.5 text-[10.5px] text-atc-faint">kt</span>
        </span>
        <span className="text-atc-dim">
          <span className="mr-1 font-sans text-[11px] text-atc-faint">
            {t("weather.crosswind")}
          </span>
          {crossValue}
          <span className="ml-0.5 text-[10.5px] text-atc-faint">kt</span>
          {sideLabel ? (
            <span className="ml-1 font-sans text-[10.5px] text-atc-text">
              {sideLabel}
            </span>
          ) : null}
        </span>
      </div>
    </li>
  );
}

function IconStat({ icon, label, value }) {
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-1.5 text-atc-dim">
        <span className="flex-none opacity-75">{icon}</span>
        <span className="text-[12px]">{label}</span>
      </div>
      <div className="notranslate mt-1.5 font-mono text-[15px] tabular-nums text-atc-text">
        <AnimatedNumber value={value} />
      </div>
    </div>
  );
}

// ── Local view ──────────────────────────────────────────────────────────────
function LocalView({ local, loading, t, units }) {
  const tempC = local?.temperatureC;
  const tempValue =
    tempC == null
      ? loading
        ? "…"
        : "—"
      : `${Math.round(convertTemperatureFromC(tempC, units.temperature))}`;
  const unitLabel = temperatureUnitLabel(units.temperature);
  const glyph = weatherGlyphKey(local?.weatherCode, local?.isDay !== false);
  const rangePct = temperatureRangePct(tempC);
  const condition = local
    ? t(getWeatherConditionKey(local.weatherCode))
    : t("weather.pending");
  const feels = local?.apparentTemperatureC;
  const feelsText =
    feels == null
      ? ""
      : t("weather.feelsLike", { value: degree(feels, units) });
  const trendKey = temperatureTrendKey(tempC, local?.hourly);
  const heroLine = [condition, feelsText].filter(Boolean).join(" · ");

  const windMph =
    local?.windSpeedKt == null
      ? "—"
      : `${Math.round(Number(local.windSpeedKt) * 1.15078)} mph`;
  const humidity =
    local?.humidity == null ? "—" : `${Math.round(local.humidity)}%`;
  const uv = toNumber(local?.uvIndex);
  const uvValue =
    uv == null ? "—" : `${Math.round(uv)} ${t(uvLevelKey(uv))}`.trim();
  const precipProb = toNumber(local?.hourly?.[0]?.precipitationProbability);
  const precipValue = precipProb == null ? "—" : `${Math.round(precipProb)}%`;
  const pressure =
    local?.pressureMslHpa == null ? "—" : `${Math.round(local.pressureMslHpa)}`;
  const visKm =
    local?.visibilityFt == null
      ? "—"
      : `${Math.round(Number(local.visibilityFt) * 0.0003048)} km`;

  const hours = local?.hourly ?? [];
  const summary = local
    ? `${condition} ${t("weather.now")}${
        upcomingPrecip(hours) ? `, ${t("weather.showersLater")}` : ""
      }.`
    : "";

  return (
    <>
      <HeroCard
        icon={
          <WeatherGlyph glyph={glyph} size={20} strokeWidth={1.7} />
        }
      >
        <div className="flex items-start justify-between pr-7">
          <div className="flex items-baseline gap-1.5">
            <span className="notranslate text-[42px] leading-none tracking-[-0.03em] text-atc-text">
              <AnimatedNumber value={tempValue} />
            </span>
            <span className="text-[16px] text-atc-dim">
              {unitLabel}
            </span>
          </div>
        </div>
        <div className="mt-3.5 h-1 overflow-hidden rounded-full bg-[var(--atc-line)]">
          {rangePct != null ? (
            <div
              className="weather-temperature-scale__fill h-full rounded-full"
              style={{ width: `${rangePct * 100}%` }}
            />
          ) : null}
        </div>
        <p className="mt-3.5 text-[13.5px] leading-[1.48] text-atc-dim">
          {heroLine}
          {trendKey ? `. ${t(trendKey)}` : heroLine ? "." : null}
        </p>
      </HeroCard>

      <MetricGrid>
        <MetricCell icon={<Wind />} label={t("weather.wind")} value={windMph} />
        <MetricCell icon={<Droplets />} label={t("weather.humidity")} value={humidity} />
        <MetricCell icon={<Sun />} label={t("weather.uvIndex")} value={uvValue} />
        <MetricCell icon={<CloudRain />} label={t("weather.precip")} value={precipValue} />
        <MetricCell icon={<Gauge />} label={t("weather.pressure")} value={pressure} unit={local?.pressureMslHpa == null ? undefined : "hPa"} />
        <MetricCell icon={<Eye />} label={t("weather.visibility")} value={visKm} />
      </MetricGrid>

      {hours.length > 0 ? (
        <div className="weather-wayfinding-detail border-b border-[var(--airport-wayfinding-divider)] bg-[var(--airport-wayfinding-content)]">
          <div className="weather-wayfinding-detail__label">
            {t("weather.nextHours")}
          </div>
          <div className="mt-3 grid grid-cols-6 gap-1.5">
            {hours.map((hour, index) => (
              <div
                key={index}
                className="flex flex-col items-center gap-2"
              >
                <span className="text-[12px] text-atc-dim">
                  <AnimatedNumber value={index === 0 ? t("weather.now") : String(hour.time).split(":")[0]} />
                </span>
                <WeatherGlyph
                  glyph={weatherGlyphKey(hour.weatherCode, true)}
                  size={17}
                  strokeWidth={1.7}
                  className="text-atc-dim"
                />
                <span className="notranslate font-mono text-[13.5px] tabular-nums text-atc-text">
                  <AnimatedNumber value={hour.temperatureC == null
                    ? "—"
                    : `${Math.round(convertTemperatureFromC(hour.temperatureC, units.temperature))}°`} />
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {summary ? (
        <p className="weather-wayfinding-detail bg-[var(--airport-wayfinding-content)] text-[13px] leading-[1.48] text-atc-dim">
          {summary}
        </p>
      ) : null}
    </>
  );
}

// Degree-only temperature (mock convention), respecting the unit preference.
function degree(celsius, units) {
  if (celsius == null || !Number.isFinite(Number(celsius))) return "—";
  return `${Math.round(convertTemperatureFromC(Number(celsius), units.temperature))}°`;
}
