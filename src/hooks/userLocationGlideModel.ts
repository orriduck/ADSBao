import { getDistanceNm } from "@/utils/aircraftTrafficIntent";
import { clamp } from "@/utils/math";

export type GlidePoint = { lat: number; lon: number };

export type UserLocationGlide = {
  from: GlidePoint;
  to: GlidePoint;
  startedAt: number;
  durationMs: number;
};

// A GPS fix arrives about once a second while driving. The camera and the
// location marker glide from where they are now to the new fix over the time
// the previous fix took to arrive, so the next fix lands just as the glide
// ends: steady motion one fix behind, never ahead of the device.
export const USER_LOCATION_GLIDE_MAX_MS = 1_200;
// A jump this large is a relocation (first fix, GPS recovery, debug teleport),
// not driving; it snaps instead of sliding across the map.
const USER_LOCATION_GLIDE_SNAP_NM = 0.5;

export function userLocationGlidePosition(
  glide: UserLocationGlide | null,
  now: number,
): GlidePoint | null {
  if (!glide) return null;
  const elapsed = now - glide.startedAt;
  if (glide.durationMs <= 0 || elapsed >= glide.durationMs) return glide.to;
  const progress = clamp(elapsed / glide.durationMs, 0, 1);
  let lonDelta = glide.to.lon - glide.from.lon;
  if (lonDelta > 180) lonDelta -= 360;
  if (lonDelta < -180) lonDelta += 360;
  let lon = glide.from.lon + lonDelta * progress;
  if (lon > 180) lon -= 360;
  if (lon < -180) lon += 360;
  return {
    lat: glide.from.lat + (glide.to.lat - glide.from.lat) * progress,
    lon,
  };
}

export function isUserLocationGliding(
  glide: UserLocationGlide | null,
  now: number,
) {
  return Boolean(glide) && now - glide.startedAt < glide.durationMs;
}

export function beginUserLocationGlide(
  previous: UserLocationGlide | null,
  target: GlidePoint,
  now: number,
): UserLocationGlide {
  if (
    previous &&
    previous.to.lat === target.lat &&
    previous.to.lon === target.lon
  ) {
    return previous;
  }
  const from = userLocationGlidePosition(previous, now);
  const distanceNm = from
    ? getDistanceNm(from.lat, from.lon, target.lat, target.lon)
    : null;
  const snaps =
    !previous ||
    !from ||
    distanceNm == null ||
    distanceNm > USER_LOCATION_GLIDE_SNAP_NM;
  return {
    from: snaps ? target : from,
    to: target,
    startedAt: now,
    durationMs: snaps
      ? 0
      : clamp(now - previous.startedAt, 0, USER_LOCATION_GLIDE_MAX_MS),
  };
}
