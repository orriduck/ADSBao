import { clamp, toFiniteNumber } from "@/utils/math";
import { isLightMapTheme } from "@/models/airport/airportMapModel";
import type { SunPosition } from "@/models/airport/sunPositionModel";

export interface VolumetricAtmosphereWeather {
  rawVisib?: unknown;
  vis?: unknown;
  wxString?: unknown;
  rawTemp?: unknown;
  rawDewp?: unknown;
  rawWdir?: unknown;
  rawWspd?: unknown;
  rawWvrb?: unknown;
  clouds?: unknown;
}

export interface VolumetricAtmosphereState {
  theme: "light" | "dark";
  /** [0.08..0.84] fractional cloud cover derived from METAR sky condition */
  cloudCoverage: number;
  /** [0..1] low-level fog/mist density derived from METAR visibility & weather */
  fogDensity: number;
  /** Cloud drift velocity in Web Mercator world units (0..1) per second */
  driftVx: number;
  driftVy: number;
  /** Sun light direction in screen-aligned 2D unit vector (+x east, +y south) */
  sunDirX: number;
  sunDirY: number;
  /** [0..1] solar brightness factor (low at dusk/night, 1 in full daylight) */
  sunStrength: number;
  /** Cloud shadow offset in UV/world scale (stronger at low grazing sun) */
  shadowOffsetScale: number;
}

const DEG_TO_RAD = Math.PI / 180;
const SM_TO_KM = 1.609344;

const CLOUD_COVER_MAP: Record<string, number> = {
  CLR: 0.08,
  SKC: 0.08,
  CAVOK: 0.08,
  NSC: 0.1,
  NCD: 0.1,
  FEW: 0.22,
  SCT: 0.4,
  BKN: 0.62,
  OVC: 0.82,
  VV: 0.84,
};

function parseVisibilityKm(weather: VolumetricAtmosphereWeather, raw: string): number | null {
  if (/\bCAVOK\b/.test(raw)) return 10;
  const metres = raw.match(/\s(\d{4})(?:NDV)?\s/);
  if (metres) return Number(metres[1]) / 1000;
  const visText = String(weather.vis ?? "");
  const miles =
    toFiniteNumber(weather.rawVisib) ??
    toFiniteNumber(visText.match(/[\d.]+/)?.[0]);
  if (miles != null) return miles * SM_TO_KM;
  const smMatch = raw.match(/\sP?(?:(\d+)\s)?(?:(\d+)\/(\d+)|(\d+))SM\s/);
  if (!smMatch) return null;
  const [, whole, num, den, plain] = smMatch;
  const sm = plain ? Number(plain) : Number(whole ?? 0) + Number(num) / Number(den);
  return Number.isFinite(sm) ? sm * SM_TO_KM : null;
}

function parseCloudCoverage(
  weather: VolumetricAtmosphereWeather | null | undefined,
  rawMetar: string,
): number {
  let maxCover = -1;

  if (Array.isArray(weather?.clouds)) {
    for (const layer of weather.clouds) {
      const cover = String((layer as any)?.cover ?? (layer as any)?.code ?? "").toUpperCase();
      if (cover in CLOUD_COVER_MAP) {
        maxCover = Math.max(maxCover, CLOUD_COVER_MAP[cover]);
      }
    }
  }

  const tokenMatches = rawMetar.matchAll(/\b(CAVOK|SKC|CLR|NSC|NCD|FEW|SCT|BKN|OVC|VV)(?:\d{3}|\/\/\/)?\b/g);
  for (const match of tokenMatches) {
    const code = match[1];
    if (code in CLOUD_COVER_MAP) {
      maxCover = Math.max(maxCover, CLOUD_COVER_MAP[code]);
    }
  }

  if (maxCover >= 0) return clamp(maxCover, 0.08, 0.84);
  // Subtle default aerial cumulus/cirrus presence when no METAR is loaded yet
  return 0.28;
}

function parseFogDensity(
  weather: VolumetricAtmosphereWeather | null | undefined,
  rawMetar: string,
): number {
  if (!weather && !rawMetar.trim()) return 0.14;
  const km = weather ? parseVisibilityKm(weather, rawMetar) : null;
  let fog = 0.08;
  if (km != null) {
    if (km <= 1) fog = 0.92;
    else if (km <= 2.5) fog = 0.72;
    else if (km <= 5) fog = 0.46;
    else if (km <= 8) fog = 0.24;
    else fog = 0.08;
  }

  const wx = String(weather?.wxString ?? rawMetar);
  if (/\b(?:FZ|MI|BC|PR|DR|BL|SH)?FG\b/.test(wx)) fog = Math.max(fog, 0.85);
  else if (/\bBR\b/.test(wx)) fog = Math.max(fog, 0.52);
  else if (/\b(HZ|FU|DU|SA)\b/.test(wx)) fog = Math.max(fog, 0.36);

  const temp = toFiniteNumber(weather?.rawTemp);
  const dew = toFiniteNumber(weather?.rawDewp);
  if (temp != null && dew != null && temp - dew <= 2) {
    fog = Math.min(1, fog + 0.12);
  }
  return Math.round(clamp(fog, 0.04, 1) * 100) / 100;
}

function resolveWindDrift(weather: VolumetricAtmosphereWeather | null | undefined): {
  driftVx: number;
  driftVy: number;
} {
  const dir = weather?.rawWvrb ? null : toFiniteNumber(weather?.rawWdir);
  const spdKt = toFiniteNumber(weather?.rawWspd);
  // Wind blows TOWARD dir + 180°. Default gentle westerly drift (~260° -> east-northeast).
  const blowToDeg = dir != null ? (dir + 180) % 360 : 82;
  const effectiveKt = spdKt != null && spdKt > 0 ? clamp(spdKt, 4, 38) : 10;
  // Serene aerial drift rate in normalized Mercator world units / sec
  const speedWorldPerSec = 0.000018 + effectiveKt * 0.0000022;
  const rad = blowToDeg * DEG_TO_RAD;
  return {
    driftVx: Math.sin(rad) * speedWorldPerSec,
    driftVy: -Math.cos(rad) * speedWorldPerSec,
  };
}

/**
 * Resolves METAR-driven volumetric cloud/fog parameters and solar lighting vector.
 */
export function resolveVolumetricAtmosphereState({
  theme,
  weather,
  rawMetar = "",
  sunLight = null,
}: {
  theme: unknown;
  weather?: VolumetricAtmosphereWeather | null;
  rawMetar?: string;
  sunLight?: SunPosition | null;
}): VolumetricAtmosphereState {
  const normalizedTheme: "light" | "dark" = isLightMapTheme(theme) ? "light" : "dark";
  const body = ` ${String(rawMetar || "").split(" RMK ")[0]} `;
  const cloudCoverage = parseCloudCoverage(weather, body);
  const fogDensity = parseFogDensity(weather, body);
  const { driftVx, driftVy } = resolveWindDrift(weather);

  // Direction TOWARD the sun in screen coordinates (+x east, +y south)
  const hasDaySun =
    sunLight != null &&
    Number.isFinite(sunLight.azimuthDeg) &&
    Number.isFinite(sunLight.elevationDeg) &&
    sunLight.elevationDeg > 2;
  const azimuthDeg = hasDaySun
    ? ((sunLight!.azimuthDeg % 360) + 360) % 360
    : 258;
  const elevationDeg = hasDaySun
    ? clamp(sunLight!.elevationDeg, 8, 65)
    : 22;
  const azRad = azimuthDeg * DEG_TO_RAD;
  const sunDirX = Math.sin(azRad);
  const sunDirY = -Math.cos(azRad);

  const sunStrength =
    normalizedTheme === "light"
      ? hasDaySun
        ? clamp((elevationDeg - 4) / 28, 0.45, 1)
        : 0.78
      : 0.22;

  // Lower sun casts longer cloud shadows across the landscape
  const shadowOffsetScale = clamp(1.0 / Math.tan(elevationDeg * DEG_TO_RAD), 0.7, 3.2);

  return {
    theme: normalizedTheme,
    cloudCoverage,
    fogDensity,
    driftVx,
    driftVy,
    sunDirX,
    sunDirY,
    sunStrength,
    shadowOffsetScale,
  };
}

/**
 * Smooth zoom-based visibility envelope: strongest at regional/approach views
 * (zoom 6..12.5), gently fading out as the user zooms into runway/taxiway detail
 * so airport pavement and taxiing aircraft stay razor-sharp.
 */
export function resolveVolumetricZoomFactor(zoom: number): {
  cloudAlpha: number;
  fogAlpha: number;
} {
  if (!Number.isFinite(zoom)) return { cloudAlpha: 0.7, fogAlpha: 0.6 };
  const smoothstep = (e0: number, e1: number, x: number) => {
    const t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  };
  // Fade clouds in above zoom 4.5, gently fade out between zoom 12.2 and 14.8
  const cloudIn = smoothstep(4.0, 6.2, zoom);
  const cloudOut = 1 - smoothstep(12.2, 14.8, zoom);
  // Fog lingers slightly closer into approach zoom (13.5..15.4) for low-vis immersion
  const fogIn = smoothstep(4.5, 6.5, zoom);
  const fogOut = 1 - smoothstep(13.2, 15.6, zoom);
  return {
    cloudAlpha: cloudIn * cloudOut,
    fogAlpha: fogIn * fogOut,
  };
}
