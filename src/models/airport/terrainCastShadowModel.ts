// Ray-marched DEM terrain cast shadow model for light-mode aerial views.
//
// Given a low-resolution Float32Array elevation grid covering the viewport
// (sampled from AWS Terrarium DEM tiles), marches rays toward the sun to
// compute true large-scale mountain cast shadows across valleys and plains,
// with soft atmospheric Rayleigh penumbra and distance scatter falloff.
//
// Runs ONCE when the map settles (~3-5 ms on a 168x112 grid) and renders as a
// static multiply-blended overlay — 0.00 ms/frame while idle.

import type { SunPosition } from "@/models/airport/sunPositionModel";

export const TERRARIUM_TILE_URL_TEMPLATE =
  "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";

export type CastShadowFieldParams = {
  elevations: Float32Array;
  width: number;
  height: number;
  metersPerPixel: number;
  azimuthDeg: number;
  elevationDeg: number;
  /** Slight vertical relief boost so gentle coastal ridges still cast legible atmospheric shadows */
  verticalExaggeration?: number;
};

export type ResolvedCastShadowSun = {
  azimuthDeg: number;
  elevationDeg: number;
  maxOpacity: number;
};

const DEG_TO_RAD = Math.PI / 180;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function decodeTerrariumElevationMeters(r: number, g: number, b: number): number {
  return r * 256 + g + b / 256 - 32768;
}

export function latLonToTilePixel(
  lat: number,
  lon: number,
  zoom: number,
): { tileX: number; tileY: number; px: number; py: number } {
  const n = 2 ** zoom;
  const xFloat = ((lon + 180) / 360) * n;
  const latRad = Math.max(-85.0511, Math.min(85.0511, lat)) * DEG_TO_RAD;
  const yFloat =
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;
  const tileX = Math.floor(xFloat);
  const tileY = Math.floor(yFloat);
  const px = Math.min(255, Math.max(0, Math.floor((xFloat - tileX) * 256)));
  const py = Math.min(255, Math.max(0, Math.floor((yFloat - tileY) * 256)));
  return { tileX, tileY, px, py };
}

/**
 * Resolves the effective solar vector & shadow opacity for light-mode terrain
 * cast shadows. When local sun is below the horizon, falls back to a crisp
 * late-afternoon western sun (azimuth 265°, elevation 12°) so coastal ranges
 * cast broad, atmospheric shadows eastward across valleys.
 */
export function resolveCastShadowSun(
  sun: SunPosition | null | undefined,
): ResolvedCastShadowSun {
  if (!sun || !Number.isFinite(sun.azimuthDeg) || !Number.isFinite(sun.elevationDeg)) {
    return { azimuthDeg: 265, elevationDeg: 12, maxOpacity: 0.28 };
  }
  const isDaytime = sun.elevationDeg > 2;
  const azimuthDeg = isDaytime ? ((sun.azimuthDeg % 360) + 360) % 360 : 265;
  // Cap elevation at 28° so even midday terrain retains subtle long-range atmospheric shadow depth
  const elevationDeg = isDaytime
    ? Math.max(6, Math.min(28, sun.elevationDeg))
    : 12;
  const lowSun = 1 - smoothstep(10, 28, elevationDeg);
  const maxOpacity = 0.22 + lowSun * 0.12;
  return { azimuthDeg, elevationDeg, maxOpacity };
}

/**
 * Computes a normalized [0..1] terrain cast shadow mask for every cell in the
 * viewport heightfield by marching rays toward the sun.
 */
export function computeTerrainCastShadowField({
  elevations,
  width,
  height,
  metersPerPixel,
  azimuthDeg,
  elevationDeg,
  verticalExaggeration = 2.6,
}: CastShadowFieldParams): Float32Array {
  const out = new Float32Array(width * height);
  if (width < 2 || height < 2 || metersPerPixel <= 0) return out;

  // Direction TOWARD the sun in screen pixel coordinates (+x east, +y south)
  const azRad = azimuthDeg * DEG_TO_RAD;
  const dirX = Math.sin(azRad);
  const dirY = -Math.cos(azRad);
  const sunTan = Math.tan(Math.max(4, Math.min(45, elevationDeg)) * DEG_TO_RAD);

  const maxSteps = 44;
  const stepPx = 1.45;

  for (let y = 0; y < height; y += 1) {
    const rowOffset = y * width;
    for (let x = 0; x < width; x += 1) {
      const h0 = elevations[rowOffset + x];
      // Treat sea/water slightly above 0m cleanly so mountains can cast shadows onto bays & plains
      const baseH = h0 < 0 ? 0 : h0;

      let bestExcess = -1;
      let bestStep = 0;

      for (let step = 1; step <= maxSteps; step += 1) {
        const distPx = step * stepPx;
        const sx = Math.round(x + dirX * distPx);
        const sy = Math.round(y + dirY * distPx);
        if (sx < 0 || sx >= width || sy < 0 || sy >= height) break;

        const hs = elevations[sy * width + sx];
        if (hs <= baseH + 8) continue;

        const riseMeters = (hs - baseH) * verticalExaggeration;
        const runMeters = distPx * metersPerPixel;
        const excess = riseMeters / runMeters - sunTan;
        if (excess > bestExcess) {
          bestExcess = excess;
          bestStep = step;
        }
      }

      if (bestExcess > -0.025) {
        // Soft atmospheric penumbra + gentle Rayleigh scatter attenuation over distance
        const penumbra = smoothstep(-0.025, 0.085, bestExcess);
        const distanceFade = Math.exp(-bestStep / 34);
        out[rowOffset + x] = penumbra * (0.45 + 0.55 * distanceFade);
      }
    }
  }

  return out;
}
