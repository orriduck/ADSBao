import { AIRPORT_MAP_ZOOM } from "./aviation";

export const AIRPORT_MAP_FALLBACK_CENTER = {
  lat: 33.9416,
  lon: -118.4085,
};

export const AIRPORT_MAP_PANES = {
  surface: {
    name: "airport-map-surface-overlay",
    zIndex: 360,
  },
  // Crisp-line runway/taxiway night lighting, just above the runway/taxiway
  // surfaces and below airspace.
  runwayLights: {
    name: "airport-map-runway-lights",
    zIndex: 380,
  },
  airspace: {
    name: "airport-map-airspace",
    zIndex: 395,
  },
  trace: {
    name: "airport-map-trace",
    zIndex: 405,
  },
  badge: {
    name: "airport-map-badge",
    zIndex: 420,
  },
  candidateSpot: {
    name: "airport-map-candidate-spot",
    zIndex: 430,
  },
  // Single canvas for all aircraft glyphs. Sits above the trace/badge panes so
  // planes draw on top of their own trail, matching the old marker pane (~600).
  aircraft: {
    name: "airport-map-aircraft",
    zIndex: 600,
  },
};

// Color values intentionally resolve through CSS variables so each
// theme/palette can own the map treatment without changing JS.
export const SELECTED_AIRCRAFT_TRACE_STYLE = {
  maxRenderPoints: 140,
  dark: {
    glowColor: "var(--aviation-trace-glow)",
    glowOpacity: 0.22,
    glowWeight: 12,
    lineColor: "var(--aviation-trace-line)",
    lineOpacity: 0.94,
    lineWeight: 3.2,
    pointColor: "var(--aviation-trace-point)",
    pointFillOpacity: 0.5,
    pointRadius: 2,
  },
  light: {
    glowColor: "var(--aviation-trace-glow)",
    glowOpacity: 0.18,
    glowWeight: 9,
    lineColor: "var(--aviation-trace-line)",
    lineOpacity: 0.82,
    lineWeight: 3,
    pointColor: "var(--aviation-trace-point)",
    pointFillOpacity: 0.34,
    pointRadius: 1.8,
  },
};

export const RUNWAY_APPROACH_LINE_PROFILES = [
  {
    zoom: AIRPORT_MAP_ZOOM.approach,
    distanceSm: 3.2,
    opacity: 0.18,
  },
  {
    zoom: AIRPORT_MAP_ZOOM.airport,
    distanceSm: 1.25,
    opacity: 0.2,
  },
  {
    zoom: AIRPORT_MAP_ZOOM.detail,
    distanceSm: 0.62,
    opacity: 0.22,
  },
];

export const RUNWAY_ANNOTATION_STYLE_CONFIG = {
  lineStyles: {
    dark: {
      color: "var(--aviation-runway-annotation-line)",
      weight: 3.2,
      opacity: 0.52,
    },
    night: {
      color: "var(--runway-night-line)",
      weight: 1.6,
      opacity: 0.52,
    },
    light: {
      color: "var(--aviation-runway-annotation-line)",
      weight: 3,
      opacity: 0.42,
    },
  },
};
