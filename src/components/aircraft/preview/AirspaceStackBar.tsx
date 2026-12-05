import type { CSSProperties } from "react";
import { useI18n } from "@/features/app-shell/i18n/useI18n";
import { airspaceChartStrokeColor } from "@/features/airport/map/airspaceOverlayModel";
import { cn } from "@/lib/utils";
import { uniqueAirspaces } from "./airspacePagerModel";
import { buildAirspaceStack } from "./airspaceStackModel";

type AirspaceStackBarProps = {
  airspaces?: Record<string, any>[] | null;
  selectedAirspaceId?: string;
  onSelectAirspace?: ((airspaceId: string) => void) | null;
  compact?: boolean;
};

export default function AirspaceStackBar({
  airspaces = [],
  selectedAirspaceId = "",
  onSelectAirspace = null,
  compact = false,
}: AirspaceStackBarProps) {
  const { locale, t } = useI18n();
  const stack = buildAirspaceStack(uniqueAirspaces(airspaces), selectedAirspaceId, {
    zh: String(locale).toLowerCase().startsWith("zh"),
    labelGapPct: compact ? 26 : undefined,
  });
  if (stack.segments.length === 0) return null;
  const laneWidth = 100 / stack.laneCount;

  return (
    <div
      role="group"
      aria-label={t("preview.airspaceStack")}
      className={cn("airspace-stack", compact && "airspace-stack--compact")}
    >
      <div className="airspace-stack-scale" aria-hidden="true">
        {stack.labels ? (
          <>
            <span style={{ bottom: `${stack.labels.ceiling.pct}%` }}>
              {stack.labels.ceiling.label}
            </span>
            <span style={{ bottom: `${stack.labels.floor.pct}%` }}>
              {stack.labels.floor.label}
            </span>
          </>
        ) : null}
      </div>
      <div className="airspace-stack-track">
        {stack.segments.map((segment) => {
          const range = [segment.floorLabel, segment.ceilingLabel].filter(Boolean).join(" – ");
          return (
            <button
              key={segment.id}
              type="button"
              aria-label={[segment.name, range].filter(Boolean).join(": ")}
              aria-pressed={segment.active}
              title={segment.name || undefined}
              disabled={stack.segments.length < 2}
              onClick={() => onSelectAirspace?.(segment.id)}
              className="airspace-stack-segment"
              style={
                {
                  bottom: `${segment.bottomPct}%`,
                  height: `${segment.heightPct}%`,
                  left: `${segment.lane * laneWidth}%`,
                  width: `${laneWidth}%`,
                  "--airspace-stack-color": airspaceChartStrokeColor(segment.category),
                } as CSSProperties
              }
            >
              <span aria-hidden="true" />
            </button>
          );
        })}
      </div>
    </div>
  );
}
