import { Fragment, useMemo, useState, type ReactNode } from "react";
import AnimatedNumber from "@/components/ui/AnimatedNumber";
import GlassLens from "@/components/ui/glass-lens/GlassLens";
import { LIVE_ROLL_STEPS } from "@/components/ui/numberText";
import { useI18n } from "@/features/app-shell/i18n/useI18n";
import { useUnitPreferences } from "@/features/app-shell/unitPreferences/UnitPreferencesProvider";
import {
  buildSidebarStats,
  type SidebarStat,
} from "@/features/airport/explorer/sidebarStatsModel";
import { defaultGroundSpeedUnit, type GroundSpeedUnit } from "@/utils/units";

const LIVE_STAT_STEPS: Record<string, number | undefined> = {
  selfSpeed: LIVE_ROLL_STEPS.speed,
  selfAltitude: LIVE_ROLL_STEPS.altitude,
  heading: LIVE_ROLL_STEPS.heading,
};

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

  const renderPill = (stat: SidebarStat) => {
    const { id, labelKey, value, unit, prefix, interaction } = stat;
    if (value == null && (id === "atc" || id === "spotting")) return null;
    let active = false;
    let selectsView = false;
    let onClick: (() => void) | undefined;
    if (interaction.kind === "view") {
      active = activeView === interaction.view;
      selectsView = true;
      onClick = () => onViewChange?.(interaction.view);
    } else if (interaction.kind === "spotting") {
      active = activeView === "spotting";
      selectsView = true;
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
    const liveStep = LIVE_STAT_STEPS[id];
    const label = t(labelKey);

    if (!onClick) {
      return (
        <span key={id} className="sidebar-telemetry-pill sidebar-telemetry-pill--static">
          <span className="sidebar-telemetry-pill__label">{label}</span>
          <span className="sidebar-telemetry-pill__value tabular-nums">
            <AnimatedNumber value={displayText} liveStep={liveStep} />
          </span>
        </span>
      );
    }

    return (
      <button
        key={id}
        type="button"
        data-active={active ? "true" : undefined}
        data-lens-selected={selectsView && active ? "true" : undefined}
        aria-pressed={active}
        aria-label={`${label}: ${displayText}`}
        onClick={onClick}
        className="sidebar-telemetry-pill"
      >
        <span className="sidebar-telemetry-pill__label">{label}</span>
        <span className="sidebar-telemetry-pill__value tabular-nums">
          <AnimatedNumber value={displayText} liveStep={liveStep} />
        </span>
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

  const secondaryItems: Array<{ key: string; node: ReactNode }> = [];

  const pushStat = (stat: SidebarStat | undefined) => {
    if (!stat) return;
    const node = renderPill(stat);
    if (node) secondaryItems.push({ key: stat.id, node });
  };

  if (nearMe) {
    pushStat(briefingStat);
    pushStat(speedStat);
    pushStat(altitudeStat);
    pushStat(headingStat);
    if (nearbyAirportCount > 0) {
      secondaryItems.push({
        key: "nearbyAirports",
        node: (
          <span className="sidebar-telemetry-pill sidebar-telemetry-pill--static">
            <span className="sidebar-telemetry-pill__label">{t("sidebar.nearby")}</span>
            <span className="sidebar-telemetry-pill__value tabular-nums">
              <AnimatedNumber value={nearbyAirportCount} />
            </span>
          </span>
        ),
      });
    }
  } else {
    pushStat(weatherStat);
    if (flightRulesStat && flightRulesStat.value) {
      pushStat(flightRulesStat);
    }
    if (atcStat && atcCount > 0) pushStat(atcStat);
    if (spottingStat && spottingCount > 0) pushStat(spottingStat);
  }

  const totalStatCount = 1 + secondaryItems.length;
  const primarySpansFull = totalStatCount % 2 === 1;

  return (
    <div className="sidebar-telemetry-strip glass-lens-host">
      <GlassLens
        activeKey={activeView}
        layoutKey={String(totalStatCount)}
        selector='[data-lens-selected="true"]'
      />
      <button
        type="button"
        data-primary="true"
        data-span={primarySpansFull ? "full" : undefined}
        data-active={isTraffic ? "true" : undefined}
        data-lens-selected={isTraffic ? "true" : undefined}
        aria-pressed={isTraffic}
        onClick={() => onViewChange?.("traffic")}
        className="sidebar-telemetry-pill sidebar-telemetry-pill--primary"
      >
        <span className="sidebar-telemetry-pill__label">
          {nearMe ? t("sidebar.nearby") : t("sidebar.flights")}
        </span>
        <span className="sidebar-telemetry-pill__value tabular-nums">
          <AnimatedNumber value={aircraft.length} />
        </span>
      </button>
      {secondaryItems.map((item) => (
        <Fragment key={item.key}>{item.node}</Fragment>
      ))}
      {footer}
    </div>
  );
}
