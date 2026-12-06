import { SELECTED_AIRCRAFT_TRACE_STYLE } from "@/config/airportMap";
import { isLightMapTheme } from "@/models/airport/airportMapModel";

const ROUTE_DASH_ARRAY = "10 12";

export function buildFlightRouteLayerStyles({
  theme = "dark",
  opacity = 1,
} = {}) {
  const normalizedOpacity = Number.isFinite(Number(opacity))
    ? Number(opacity)
    : 1;
  const traceStyle =
    isLightMapTheme(theme)
      ? SELECTED_AIRCRAFT_TRACE_STYLE.light
      : SELECTED_AIRCRAFT_TRACE_STYLE.dark;
  const color = traceStyle.lineColor;

  return {
    glow: {
      color,
      opacity: 0.18 * normalizedOpacity,
      weight: traceStyle.glowWeight,
      dashArray: ROUTE_DASH_ARRAY,
    },
    route: {
      color,
      opacity: 0.58 * normalizedOpacity,
      weight: Math.max(1, traceStyle.lineWeight - 0.4),
      dashArray: ROUTE_DASH_ARRAY,
    },
  };
}
