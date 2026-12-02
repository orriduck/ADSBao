import { useMemo, useState } from "react";
import AnimatedNumber from "@/components/ui/AnimatedNumber";
import { useI18n } from "@/features/app-shell/i18n/useI18n";
import { useUnitPreferences } from "@/features/app-shell/unitPreferences/UnitPreferencesProvider";
import {
  buildSidebarStats,
  type SidebarStat,
} from "@/features/airport/explorer/sidebarStatsModel";
import { defaultGroundSpeedUnit, type GroundSpeedUnit } from "@/utils/units";
import { useAirportLocalTime } from "@/hooks/useAirportLocalTime";

export default function SidebarViewSwitch({
  activeView = "traffic",
  onViewChange,
  metar = null,
  metarLoading = false,
  localWeather = null,
  localWeatherLoading = false,
  aircraft = [],
  nearbyAirportCount = 0,
  frequencies = [],
  candidateSpotCount = 0,
  onOpenSpotting,
  nearMe = false,
  nearMeSelfSpeedMps = null,
  nearMeSelfAltitudeMeters = null,
  nearMeSelfHeadingDeg = null,
  footer = null,
}) {
  const { t } = useI18n();
  const { preferences: units } = useUnitPreferences();
  const [speedUnitOverride, setSpeedUnitOverride] =
    useState<GroundSpeedUnit | null>(null);
  const defaultSpeedUnit = defaultGroundSpeedUnit(units);
  const groundSpeedUnit = speedUnitOverride ?? defaultSpeedUnit;
  const atcCount = Array.isArray(frequencies) ? frequencies.length : 0;
  const spottingCount = Number(candidateSpotCount) || 0;
  const airportLocalTime = useAirportLocalTime(
    nearMe ? "" : localWeather?.timezone,
  );

  const stats = useMemo(
    () =>
      buildSidebarStats({
        nearMe,
        selfSpeedMps: nearMeSelfSpeedMps,
        selfAltitudeMeters: nearMeSelfAltitudeMeters,
        selfHeadingDeg: nearMeSelfHeadingDeg,
        groundSpeedUnit,
        metar,
        metarLoading,
        localTemperatureC: localWeather?.temperatureC ?? null,
        localWeatherLoading,
        units,
        atcCount,
        spottingCount,
      }),
    [
      nearMe,
      nearMeSelfSpeedMps,
      nearMeSelfAltitudeMeters,
      nearMeSelfHeadingDeg,
      groundSpeedUnit,
      metar,
      metarLoading,
      localWeather?.temperatureC,
      localWeatherLoading,
      units,
      atcCount,
      spottingCount,
    ],
  );

  const renderPill = (stat: SidebarStat, showShortLabel = false) => {
    const { id, labelKey, value, unit, prefix, interaction } = stat;
    if (value == null && (id === "atc" || id === "spotting")) return null;
    let active = false;
    let onClick: (() => void) | undefined;
    if (interaction.kind === "view") {
      active = activeView === interaction.view;
      onClick = () => onViewChange?.(interaction.view);
    } else if (interaction.kind === "spotting") {
      active = activeView === "spotting";
      onClick = onOpenSpotting;
    } else if (interaction.kind === "groundSpeedToggle") {
      active = groundSpeedUnit !== defaultSpeedUnit;
      onClick = () =>
        setSpeedUnitOverride(
          groundSpeedUnit === defaultSpeedUnit
            ? defaultSpeedUnit === "kmh"
              ? "mph"
              : "kmh"
            : null,
        );
    }

    const displayText = `${prefix || ""}${value ?? "—"}${unit || ""}`;
    const label = t(labelKey);

    if (!onClick) {
      return (
        <span key={id} className="sidebar-telemetry-pill sidebar-telemetry-pill--static">
          {showShortLabel ? <span className="sidebar-telemetry-pill__label">{label}</span> : null}
          <span className="tabular-nums">{displayText}</span>
        </span>
      );
    }

    return (
      <button
        key={id}
        type="button"
        data-active={active ? "true" : undefined}
        aria-pressed={active}
        aria-label={`${label}: ${displayText}`}
        onClick={onClick}
        className="sidebar-telemetry-pill"
      >
        {showShortLabel ? <span className="sidebar-telemetry-pill__label">{label}</span> : null}
        <span className="tabular-nums">{displayText}</span>
      </button>
    );
  };

  const isTraffic = activeView === "traffic";
  const weatherStat = stats.contextRow.find((stat) => stat.id === "weather");
  const flightRulesStat = stats.contextRow.find(
    (stat) => stat.id === "flightRules",
  );
  const atcStat = stats.contextRow.find((stat) => stat.id === "atc");
  const spottingStat = stats.contextRow.find((stat) => stat.id === "spotting");
  const briefingStat = stats.contextRow.find((stat) => stat.id === "briefing");
  const headingStat = stats.contextRow.find((stat) => stat.id === "heading");
  const speedStat = stats.movementRow.find((stat) => stat.id === "selfSpeed");
  const altitudeStat = stats.movementRow.find(
    (stat) => stat.id === "selfAltitude",
  );

  return (
    <div className="sidebar-telemetry-strip">
      <button
        type="button"
        data-active={isTraffic ? "true" : undefined}
        aria-pressed={isTraffic}
        onClick={() => onViewChange?.("traffic")}
        className="sidebar-telemetry-pill"
      >
        <span className="tabular-nums">
          <AnimatedNumber value={aircraft.length} />
        </span>
        <span className="sidebar-telemetry-pill__label">
          {nearMe ? t("sidebar.nearby") : t("sidebar.flights")}
        </span>
      </button>

      {nearMe ? (
        <>
          {briefingStat ? renderPill(briefingStat) : null}
          {speedStat ? renderPill(speedStat) : null}
          {altitudeStat ? renderPill(altitudeStat) : null}
          {headingStat ? renderPill(headingStat) : null}
          {nearbyAirportCount > 0 ? (
            <span className="sidebar-telemetry-pill sidebar-telemetry-pill--static">
              <span className="tabular-nums">{nearbyAirportCount}</span>
              <span className="sidebar-telemetry-pill__label">{t("sidebar.nearby")}</span>
            </span>
          ) : null}
        </>
      ) : (
        <>
          {weatherStat ? renderPill(weatherStat) : null}
          {flightRulesStat && flightRulesStat.value ? renderPill(flightRulesStat) : null}
          {airportLocalTime.value ? (
            <button
              type="button"
              data-active={activeView === "localTime" ? "true" : undefined}
              aria-pressed={activeView === "localTime"}
              aria-label={`${t("sidebar.localTime")}: ${airportLocalTime.value}`}
              onClick={() => onViewChange?.("localTime")}
              className="sidebar-telemetry-pill"
            >
              <span className="tabular-nums">{airportLocalTime.value}</span>
            </button>
          ) : null}
          {atcStat && atcCount > 0 ? renderPill(atcStat, true) : null}
          {spottingStat && spottingCount > 0 ? renderPill(spottingStat, true) : null}
        </>
      )}

      {footer ? <div className="ml-auto flex items-center">{footer}</div> : null}
    </div>
  );
}
