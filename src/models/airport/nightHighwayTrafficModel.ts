// Lightweight screen-space highway traffic particle model for night mode.
//
// Extracts visible motorway / trunk polylines ONCE when the map settles
// (projected via Leaflet's `latLngToContainerPoint` for exact 1:1 road
// alignment), spawns a sparse set of headlights (warm-white) and taillights
// (ruby-amber), and draws crisp tiny tangent-aligned light streaks gliding
// strictly along real highway curves with ZERO MapLibre repaints.

export type ScreenPoint = { x: number; y: number };

export type HighwayPolyline = {
  points: ScreenPoint[];
  cumDist: number[];
  totalLen: number;
};

export type HighwayLightParticle = {
  polyIndex: number;
  distancePx: number;
  speedPxPerSec: number;
  direction: 1 | -1;
  kind: "head" | "tail";
  streakLenPx: number;
  widthPx: number;
  alpha: number;
  ageSec: number;
};

export type SampledRoadPose = {
  x: number;
  y: number;
  dx: number; // unit tangent x
  dy: number; // unit tangent y
  edgeFade: number; // 0..1 smooth fade near polyline ends
};

const MIN_POLYLINE_PX = 28;
const MAX_POLYLINES = 260;
const MAX_PARTICLES = 240;
const EDGE_FADE_PX = 28;
const SPAWN_FADE_SEC = 0.65;

function smoothstep(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

export function isHighwayMotorwayLayer(layer: Record<string, any> | null | undefined): boolean {
  if (!layer || layer.type !== "line") return false;
  const id = String(layer.id || "").toLowerCase();
  const srcLayer = String(layer["source-layer"] || "").toLowerCase();
  if (
    id.includes("casing") ||
    id.includes("label") ||
    id.includes("name") ||
    id.includes("shield") ||
    id.includes("tunnel") ||
    id.includes("link") ||
    id.includes("ramp")
  ) {
    return false;
  }
  if (srcLayer === "transportation") {
    return id.includes("motorway") || id.includes("trunk");
  }
  return id.includes("motorway") || id.includes("trunk");
}

export function buildHighwayPolyline(points: ScreenPoint[]): HighwayPolyline | null {
  if (points.length < 2) return null;
  const cumDist: number[] = [0];
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    const dx = points[i].x - points[i - 1].x;
    const dy = points[i].y - points[i - 1].y;
    total += Math.hypot(dx, dy);
    cumDist.push(total);
  }
  if (total < MIN_POLYLINE_PX) return null;
  return { points, cumDist, totalLen: total };
}

export function extractHighwayPolylinesFromFeatures(
  features: readonly Record<string, any>[],
  project: (lngLat: [number, number]) => ScreenPoint,
): HighwayPolyline[] {
  const polylines: HighwayPolyline[] = [];
  const seenKeys = new Set<string>();

  for (const feature of features) {
    if (polylines.length >= MAX_POLYLINES) break;
    const props = feature?.properties || {};
    if (props.brunnel === "tunnel" || props.ramp === 1) continue;
    const cls = String(props.class || "").toLowerCase();
    if (cls && cls !== "motorway" && cls !== "trunk") continue;

    const geom = feature?.geometry;
    if (!geom) continue;
    const lines: number[][][] =
      geom.type === "LineString"
        ? [geom.coordinates]
        : geom.type === "MultiLineString"
          ? geom.coordinates
          : [];

    for (const rawLine of lines) {
      if (polylines.length >= MAX_POLYLINES) break;
      if (!Array.isArray(rawLine) || rawLine.length < 2) continue;

      const projected: ScreenPoint[] = [];
      for (const coord of rawLine) {
        if (!Array.isArray(coord) || coord.length < 2) continue;
        const pt = project([Number(coord[0]), Number(coord[1])]);
        if (Number.isFinite(pt.x) && Number.isFinite(pt.y)) {
          projected.push(pt);
        }
      }
      const poly = buildHighwayPolyline(projected);
      if (!poly) continue;

      const first = poly.points[0];
      const last = poly.points[poly.points.length - 1];
      const key = `${Math.round(first.x / 6)},${Math.round(first.y / 6)}-${Math.round(last.x / 6)},${Math.round(last.y / 6)}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);

      polylines.push(poly);
    }
  }

  return polylines;
}

export function spawnHighwayParticles(
  polylines: readonly HighwayPolyline[],
  zoom: number,
  rand: () => number = Math.random,
): HighwayLightParticle[] {
  if (!polylines.length) return [];

  const totalLength = polylines.reduce((sum, p) => sum + p.totalLen, 0);
  if (totalLength < MIN_POLYLINE_PX) return [];

  const targetCount = Math.min(
    MAX_PARTICLES,
    Math.max(40, Math.round(totalLength / 38)),
  );
  const zoomSpeedScale = Math.max(0.55, Math.min(1.5, (zoom - 7.5) * 0.22));
  const particles: HighwayLightParticle[] = [];

  const cumWeights: number[] = [];
  let acc = 0;
  for (const p of polylines) {
    acc += p.totalLen;
    cumWeights.push(acc);
  }

  for (let i = 0; i < targetCount; i += 1) {
    const r = rand() * totalLength;
    let polyIndex = cumWeights.findIndex((w) => w >= r);
    if (polyIndex < 0) polyIndex = polylines.length - 1;
    const poly = polylines[polyIndex];
    const direction: 1 | -1 = rand() < 0.5 ? 1 : -1;
    const kind: "head" | "tail" = direction === 1 ? "head" : "tail";
    const baseDist = rand() * poly.totalLen;
    const speed = (12 + rand() * 16) * zoomSpeedScale;

    particles.push({
      polyIndex,
      distancePx: baseDist,
      speedPxPerSec: speed,
      direction,
      kind,
      streakLenPx: kind === "head" ? 13 + rand() * 7 : 10 + rand() * 5,
      widthPx: kind === "head" ? 5.5 + rand() * 2.5 : 4.8 + rand() * 2.0,
      alpha: kind === "head" ? 0.52 + rand() * 0.34 : 0.44 + rand() * 0.32,
      ageSec: 0,
    });

    // Occasional tight 2-car platoon for organic highway flow
    if (i + 1 < targetCount && rand() < 0.4 && poly.totalLen > 50) {
      i += 1;
      const offset = (9 + rand() * 14) * -direction;
      let followDist = baseDist + offset;
      if (followDist > poly.totalLen) followDist %= poly.totalLen;
      if (followDist < 0) followDist = poly.totalLen + (followDist % poly.totalLen);
      particles.push({
        polyIndex,
        distancePx: followDist,
        speedPxPerSec: speed * (0.94 + rand() * 0.12),
        direction,
        kind,
        streakLenPx: kind === "head" ? 12 + rand() * 6 : 9 + rand() * 5,
        widthPx: kind === "head" ? 5.0 + rand() * 2.2 : 4.4 + rand() * 1.8,
        alpha: kind === "head" ? 0.45 + rand() * 0.32 : 0.38 + rand() * 0.28,
        ageSec: 0,
      });
    }
  }

  return particles;
}

export function advanceHighwayParticle(
  particle: HighwayLightParticle,
  polyLength: number,
  dtSec: number,
): void {
  if (polyLength <= 0 || dtSec <= 0) return;
  particle.ageSec += dtSec;
  let next = particle.distancePx + particle.direction * particle.speedPxPerSec * dtSec;
  if (next > polyLength) next %= polyLength;
  if (next < 0) next = polyLength + (next % polyLength);
  particle.distancePx = next;
}

export function particleSpawnFade(particle: HighwayLightParticle): number {
  return smoothstep(particle.ageSec / SPAWN_FADE_SEC);
}

export function samplePolylinePose(
  poly: HighwayPolyline,
  distancePx: number,
): SampledRoadPose {
  const clamped = Math.max(0, Math.min(poly.totalLen, distancePx));
  const { points, cumDist, totalLen } = poly;

  let lo = 0;
  let hi = cumDist.length - 2;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cumDist[mid + 1] < clamped) lo = mid + 1;
    else hi = mid;
  }

  const segStart = cumDist[lo];
  const segLen = Math.max(1e-6, cumDist[lo + 1] - segStart);
  const t = (clamped - segStart) / segLen;
  const p0 = points[lo];
  const p1 = points[lo + 1];
  const x = p0.x + (p1.x - p0.x) * t;
  const y = p0.y + (p1.y - p0.y) * t;
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const len = Math.hypot(dx, dy) || 1;

  const fadeWindowPx = Math.min(EDGE_FADE_PX, totalLen * 0.3);
  const distToEdge = Math.min(clamped, totalLen - clamped);
  const edgeFade = fadeWindowPx > 0 ? smoothstep(distToEdge / fadeWindowPx) : 1;

  return {
    x,
    y,
    dx: dx / len,
    dy: dy / len,
    edgeFade,
  };
}
