// Sun position after SunCalc (Vladimir Agafonkin, BSD-2), itself based on
// https://aa.quae.nl/en/reken/zonpositie.html. Accurate to a fraction of a
// degree, which is plenty for shadows and map light.

import { normalizeDegrees, toDegrees, toRadians } from "../../../utils/math";

const DAY_MS = 86_400_000;
const J1970 = 2_440_588;
const J2000 = 2_451_545;
const OBLIQUITY = toRadians(23.4397);
const PERIHELION = toRadians(102.9372);

export interface SunPosition {
  /** Degrees clockwise from true north. */
  azimuthDeg: number;
  /** Degrees above the horizon; negative below it. */
  elevationDeg: number;
}

function daysSinceJ2000(date: Date) {
  return date.valueOf() / DAY_MS - 0.5 + J1970 - J2000;
}

function sunCoords(days: number) {
  const meanAnomaly = toRadians(357.5291 + 0.98560028 * days);
  const center = toRadians(
    1.9148 * Math.sin(meanAnomaly) +
      0.02 * Math.sin(2 * meanAnomaly) +
      0.0003 * Math.sin(3 * meanAnomaly),
  );
  const longitude = meanAnomaly + center + PERIHELION + Math.PI;
  return {
    declination: Math.asin(Math.sin(OBLIQUITY) * Math.sin(longitude)),
    rightAscension: Math.atan2(
      Math.sin(longitude) * Math.cos(OBLIQUITY),
      Math.cos(longitude),
    ),
  };
}

export function resolveSunPosition(
  date: Date,
  latDeg: number,
  lonDeg: number,
): SunPosition {
  const days = daysSinceJ2000(date);
  const phi = toRadians(latDeg);
  const { declination, rightAscension } = sunCoords(days);
  const siderealTime = toRadians(280.16 + 360.9856235 * days) + toRadians(lonDeg);
  const hourAngle = siderealTime - rightAscension;
  const elevation = Math.asin(
    Math.sin(phi) * Math.sin(declination) +
      Math.cos(phi) * Math.cos(declination) * Math.cos(hourAngle),
  );
  // SunCalc measures azimuth from south, westwards; shift it to from-north.
  const azimuthFromSouth = Math.atan2(
    Math.sin(hourAngle),
    Math.cos(hourAngle) * Math.sin(phi) - Math.tan(declination) * Math.cos(phi),
  );
  return {
    azimuthDeg: normalizeDegrees(toDegrees(azimuthFromSouth) + 180),
    elevationDeg: toDegrees(elevation),
  };
}
