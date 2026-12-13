import { memo } from "react";
import { Plane, PlaneLanding } from "lucide-react";
import { useI18n } from "@/hooks/useI18n";
import { useUnitPreferences } from "@/providers/UnitPreferencesProvider";
import { formatFlightTelemetryMetric } from "@/models/aircraft/flightTelemetryDisplayModel";
import { formatNearbyDistanceDisplay } from "@/models/aviation/distanceDisplayModel";
import { formatAltitude, formatDistance } from "@/utils/units";
import { resolveDisplayAltitude } from "@/models/aircraft/barometricAltitudeModel";
import { useCardInteraction } from "@/hooks/useCardInteraction";
import { rowPropsEqual } from "./rowPropsEqual";

// Vertical-rate deadband: below this the aircraft reads as level and gets no
// climb/descend cue, so cruise noise doesn't flicker an arrow on every row.
const VERTICAL_CUE_FPM = 64;

function verticalCue(aircraft: Record<string, any>) {
  if (aircraft?.onGround) return "";
  const rate = Number(aircraft?.baroRate);
  if (!Number.isFinite(rate) || Math.abs(rate) < VERTICAL_CUE_FPM) return "";
  return rate > 0 ? "▲" : "▼";
}

// Single-line row: [glyph] callsign · route … distance / altitude. Distance and
// altitude share one compact tabular group on the right and are told apart by
// luminance (distance recedes to faint, altitude holds dim) rather than by a
// second line. The row is a fixed height so the virtualized list never jitters
// between routed and un-routed entries.
function AircraftRow({
  aircraft,
  aircraftId,
  selected,
  onSelectAircraft,
  altimInHg = null,
}: Record<string, any>) {
  const { t } = useI18n();
  // Press feedback only — the row already changes background on hover, so a
  // hover lift would jitter the dense list; GSAP owns transform (the CSS
  // transition below intentionally omits it).
  const { ref, onMouseDown, onMouseUp, onMouseLeave } = useCardInteraction({
    hoverScale: 1,
    hoverY: 0,
    pressScale: 0.985,
  });
  const { preferences: units } = useUnitPreferences();
  const callsign = aircraft.callsign?.trim() || aircraft.icao24 || "-";
  const onFinalRunway =
    typeof aircraft.onFinalRunwayLabel === "string"
      ? aircraft.onFinalRunwayLabel
      : "";
  const isOnFinal = Boolean(onFinalRunway);

  const onFinalDistValue = isOnFinal ? toNumber(aircraft.onFinalDistanceNm) : null;
  const distValue = toNumber(aircraft.distanceNm);
  const distanceDisplay =
    onFinalDistValue != null
      ? formatDistance(onFinalDistValue, units.distance, {
          precision: 1,
          showSubOneAs: null,
        })
      : formatNearbyDistanceDisplay(distValue, units.distance);
  const distanceMain = distanceDisplay
    ? (distanceDisplay.text ??
        (onFinalDistValue != null && distanceDisplay.value != null
          ? distanceDisplay.value.toFixed(1)
          : distanceDisplay.value))
    : "—";
  const distanceUnit = distanceDisplay?.unit || "";

  const onFinalAltAgl = isOnFinal ? toNumber(aircraft.onFinalAltitudeAglFt) : null;
  const resolvedAltitude = resolveDisplayAltitude(aircraft, altimInHg);
  const rawAltitude =
    onFinalAltAgl != null
      ? String(Math.round(onFinalAltAgl))
      : formatFlightTelemetryMetric({
          metric: "altitude",
          value: resolvedAltitude.altitudeFt,
        });
  const altitudeDisplay =
    onFinalAltAgl != null
      ? formatAltitude(onFinalAltAgl, units.altitude, {
          kind: "ground",
          precision: 0,
        })
      : rawAltitude && resolvedAltitude.altitudeFt != null
        ? formatAltitude(resolvedAltitude.altitudeFt, units.altitude, {
            kind: "cruise",
          })
        : null;
  const cue = verticalCue(aircraft);

  return (
    <button
      type="button"
      ref={ref}
      data-selected={selected ? "true" : undefined}
      onMouseDown={onMouseDown}
      onMouseUp={onMouseUp}
      onMouseLeave={onMouseLeave}
      className={`aircraft-table-card aircraft-table-row-shell flex w-full items-center text-left transition-[background,color] ${
        selected ? "aircraft-table-row--selected aircraft-table-row--active" : ""
      }`}
      aria-pressed={selected}
      onClick={() => aircraftId && onSelectAircraft?.(aircraftId)}
    >
      <span
        aria-hidden="true"
        className="aircraft-table-row-glyph"
        title={isOnFinal ? t("sidebar.onFinal") : undefined}
      >
        {isOnFinal ? (
          <PlaneLanding size={13} strokeWidth={2.2} />
        ) : (
          <Plane size={13} strokeWidth={2.4} />
        )}
      </span>

      <div className="aircraft-table-row-main flex min-w-0 flex-1 items-baseline gap-1.5">
        <span
          className="aircraft-table-callsign airport-sidebar-display-mono notranslate shrink-0 text-[calc(12.5px*var(--sb-body-scale))] text-atc-text"
          translate="no"
        >
          {callsign}
        </span>
        {isOnFinal ? (
          <span
            className="notranslate shrink-0 rounded-[4px] bg-[color-mix(in_srgb,var(--atc-text)_7%,transparent)] px-1.5 py-[1px] font-mono text-[calc(9.5px*var(--sb-body-scale))] leading-tight text-atc-dim"
            translate="no"
            title={t("sidebar.onFinalAria")}
          >
            {onFinalRunway}
          </span>
        ) : null}
      </div>

      <div className="aircraft-table-row-values flex flex-none items-baseline gap-2.5 font-mono tabular-nums">
        <span className="text-[calc(11px*var(--sb-body-scale))] text-atc-faint">
          {distanceMain}
          {distanceUnit ? (
            <span className="ml-0.5 text-[calc(7.5px*var(--sb-body-scale))] text-atc-faint">
              {distanceUnit}
            </span>
          ) : null}
        </span>
        <span className="flex min-w-[74px] items-baseline justify-end gap-0.5 text-[calc(11px*var(--sb-body-scale))] text-atc-text">
          {cue ? (
            <span
              aria-hidden="true"
              className="text-[calc(8px*var(--sb-body-scale))] leading-none text-atc-faint"
            >
              {cue}
            </span>
          ) : null}
          {aircraft.onGround ? (
            <span>{t("aircraft.gnd")}</span>
          ) : !rawAltitude || !altitudeDisplay ? (
            <span>—</span>
          ) : (
            <>
              {altitudeDisplay.prefix ? (
                <span className="notranslate text-atc-faint" translate="no">
                  {altitudeDisplay.prefix}
                </span>
              ) : null}
              <span>
                {altitudeDisplay.value}
                {onFinalAltAgl == null && resolvedAltitude.uncorrectedBaro ? (
                  <sup className="ml-[0.5px] text-[0.72em] leading-none text-atc-faint">
                    *
                  </sup>
                ) : null}
              </span>
              <span className="ml-0.5 text-[calc(7.5px*var(--sb-body-scale))] text-atc-faint">
                {String(altitudeDisplay.unit).toUpperCase()}
              </span>
            </>
          )}
        </span>
      </div>
    </button>
  );
}

// Memoized so a poll tick only re-renders rows whose displayed fields
// actually changed (the pipeline hands down fresh object identities every
// tick, so the compare is field-based — see rowPropsEqual).
export default memo(AircraftRow, (prev, next) =>
  rowPropsEqual(prev, next, {
    scalarKeys: ["selected", "aircraftId", "onSelectAircraft", "altimInHg"],
    nestedKey: "aircraft",
    nestedFields: [
      "callsign",
      "icao24",
      "distanceNm",
      "altitude",
      "baroRate",
      "onGround",
      "flight_position_source",
      "positionQuality",
      "onFinalRunwayLabel",
      "onFinalDistanceNm",
      "onFinalAltitudeAglFt",
    ],
  }),
);

function toNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}
