import { clamp, toFiniteNumber } from './math'

// Adaptive dead-reckoning + critically-damped easing for aircraft markers.
//
// Each ADS-B fix becomes an *anchor* { lat, lon, velocity, track, positionTime }.
// Per frame we project a *target* forward from the anchor along its track, and
// ease the *displayed* position toward that target with a frame-rate-independent
// first-order (critically-damped, never-overshooting) low-pass filter.
//
// Why this shape:
//  - Slow aircraft (taxi / low gs): per-update true displacement is meters — the
//    same order as ADS-B quantization noise. A naive velocity extrapolation pushes
//    the marker the wrong way then snaps back ("drift"). Here `k = smoothstep`
//    gates extrapolation OFF below LOW_KT, so the target IS the raw fix and noise
//    is never amplified forward.
//  - Steady targets: a first-order filter toward a constant/steady target cannot
//    overshoot or oscillate, so steady-state jitter is ~0 at far/mid zoom.
//  - Multi-source offsets and source switches are absorbed by the same easing —
//    no special case — because the displayed position low-passes anchor changes.
//  - New fixes update ONLY the anchor; the displayed position carries over, so a
//    marker never teleports.

const KT_TO_MPS = 0.514444
const FPM_TO_MPS = 0.00508
const GRAVITY_MPS2 = 9.80665
const METERS_PER_DEGREE_LAT = 111_320
const MAX_TURN_RATE_DEG_PER_S = 4.5
const MIN_CTRV_TURN_RATE_DEG_PER_S = 0.12
const MAX_CTRV_TURN_RAD = Math.PI / 2

// Slow/fast boundary used by the canvas model (heading arrow visibility). Kept
// as the historical 30kt so unrelated UI is unchanged.
export const SLOW_AIRCRAFT_THRESHOLD_KT = 30

// The single named tuning block. Do not scatter these as magic numbers.
export const POSITION_SMOOTHING = {
  // smoothstep gate on extrapolation: below LOW_KT the target collapses to the
  // raw fix (k=0); above HIGH_KT it is full dead-reckoning (k=1).
  LOW_KT: 8,
  HIGH_KT: 25,
  // Critically-damped easing time constant by zoom. Larger = smoother (more lag),
  // smaller = tighter tracking. High zoom favors smoothness; far zoom favors
  // tight tracking (where a few meters of lag is sub-pixel anyway).
  TAU_HIGH_S: 0.35, // zoom >= ZOOM_HIGH
  TAU_MID_S: 0.25, // ZOOM_MID <= zoom < ZOOM_HIGH
  TAU_FAR_S: 0.15, // zoom < ZOOM_MID
  // Ground/taxi fixes arrive every 2-5s without dead-reckoning; a gentler
  // critically-damped spring glides smoothly between consecutive taxi fixes
  // without overshooting or snapping.
  TAU_GROUND_S: 0.65,
  ZOOM_MID: 9,
  ZOOM_HIGH: 13,
  // The map may bridge one paid-fallback window from its last confirmed ADS-B
  // fix. Backend fallback is also one minute, so marker, route, and preview
  // context share the same stale-position horizon.
  MAX_EXTRAP_S: 60,
  // Catch-up clamp: if displayed lags the target by more than this (genuine
  // maneuver / big jump / first acquisition), snap to within this distance
  // before easing so the marker can't lag arbitrarily far behind.
  MAX_CATCHUP_M: 600,
  // Below this displayed-to-target distance the marker is "settled" and the
  // animation loop may stop for it (protects frame rate for idle/slow planes).
  SETTLE_EPSILON_M: 0.2,
} as const

const smoothstep = (edge0: number, edge1: number, x: number) => {
  if (edge1 <= edge0) return x >= edge1 ? 1 : 0
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1)
  return t * t * (3 - 2 * t)
}

export const tauForZoom = (zoom: unknown) => {
  const z = toFiniteNumber(zoom)
  const { TAU_HIGH_S, TAU_MID_S, TAU_FAR_S, ZOOM_MID, ZOOM_HIGH } =
    POSITION_SMOOTHING
  if (z == null) return TAU_MID_S
  if (z >= ZOOM_HIGH) return TAU_HIGH_S
  if (z >= ZOOM_MID) return TAU_MID_S
  return TAU_FAR_S
}

const normalizeEpochMs = (value: unknown) => {
  if (typeof value === 'string' && value.trim()) {
    const parsedIso = Date.parse(value)
    if (Number.isFinite(parsedIso)) return Math.round(parsedIso)
  }
  const number = toFiniteNumber(value)
  if (number == null) return null
  return number < 10_000_000_000 ? Math.round(number * 1000) : Math.round(number)
}

const shortestSignedAngleDeg = (fromDeg: number, toDeg: number) =>
  ((((toDeg - fromDeg) % 360) + 540) % 360) - 180

const normalizeHeadingDeg = (deg: number) => ((deg % 360) + 360) % 360

// Fix timestamp comes from the source's position-age field (`seen_pos`, falling
// back to `seen`, then ISO `fixAt`). Documented fallback: if none is present,
// use the server/receive time so a source without a position-age field is
// treated as fresh.
export const parseAdsbPositionTime = (
  aircraft: any,
  responseNow?: unknown,
  receiveTime = Date.now(),
) => {
  const serverNow =
    normalizeEpochMs(responseNow) ?? normalizeEpochMs(receiveTime) ?? Date.now()
  const ageSeconds = toFiniteNumber(aircraft?.seen_pos ?? aircraft?.seen)
  if (ageSeconds != null) {
    return serverNow - Math.max(0, ageSeconds) * 1000
  }
  const fixAtMs = normalizeEpochMs(aircraft?.fixAt)
  if (fixAtMs != null) return fixAtMs
  return serverNow
}

const resolveEffectiveTurnRateDegPerS = (aircraft: any) => {
  if (aircraft?.onGround) return 0
  const raw = toFiniteNumber(aircraft?.trackRate ?? aircraft?.estimatedTrackRate)
  if (raw == null) return 0
  return clamp(raw, -MAX_TURN_RATE_DEG_PER_S, MAX_TURN_RATE_DEG_PER_S)
}

// Project an anchor forward using exact CTRV (Constant Turn Rate & Velocity)
// arc integration when turning, falling back to straight-line dead-reckoning
// when |turnRate| < MIN_CTRV_TURN_RATE_DEG_PER_S.
const projectAircraftPosition = (aircraft: any, elapsedMs: number) => {
  const lat = toFiniteNumber(aircraft?.lat) ?? 0
  const lon = toFiniteNumber(aircraft?.lon) ?? 0
  const velocity = Math.max(0, toFiniteNumber(aircraft?.velocity) ?? 0)
  const track = toFiniteNumber(aircraft?.track) ?? 0
  const elapsedSeconds = Math.max(0, elapsedMs) / 1000

  if (!velocity || !elapsedSeconds) return { lat, lon }

  const mps = velocity * KT_TO_MPS
  const trackRad = (track * Math.PI) / 180
  const latRad = (lat * Math.PI) / 180
  const turnRateDeg = resolveEffectiveTurnRateDegPerS(aircraft)

  let northM: number
  let eastM: number
  if (Math.abs(turnRateDeg) >= MIN_CTRV_TURN_RATE_DEG_PER_S) {
    const omega = (turnRateDeg * Math.PI) / 180
    const dTheta = clamp(omega * elapsedSeconds, -MAX_CTRV_TURN_RAD, MAX_CTRV_TURN_RAD)
    // Integrate v*[cos(theta), sin(theta)] along the circular turn arc
    northM = (mps / omega) * (Math.sin(trackRad + dTheta) - Math.sin(trackRad))
    eastM = (mps / omega) * (Math.cos(trackRad) - Math.cos(trackRad + dTheta))
  } else {
    northM = mps * Math.cos(trackRad) * elapsedSeconds
    eastM = mps * Math.sin(trackRad) * elapsedSeconds
  }

  const dLat = northM / METERS_PER_DEGREE_LAT
  const lonDivisor = METERS_PER_DEGREE_LAT * Math.cos(latRad)
  const dLon = lonDivisor === 0 ? 0 : eastM / lonDivisor

  return { lat: lat + dLat, lon: lon + dLon }
}

export type AircraftAttitude = {
  headingDeg: number
  bankDeg: number
  pitchDeg: number
}

// Derive continuous 6-DOF attitude (heading, bank/roll, pitch) for both 2D
// orientation and 3D WebGL aircraft rendering. Uses real ADS-B `roll` and
// `trackRate` when available, falling back to coordinated-turn physics
// `atan(v * omega / g)` and climb-rate glide slope.
export const calculateAircraftAttitude = (
  state: any,
  nowMs = Date.now(),
): AircraftAttitude => {
  const baseHeading =
    toFiniteNumber(
      state?.onGround
        ? (state?.trueHeading ?? state?.derivedGroundHeadingDeg ?? state?.track)
        : (state?.trueHeading ?? state?.track),
    ) ?? 0
  if (!state || state.onGround) {
    return {
      headingDeg: normalizeHeadingDeg(baseHeading),
      bankDeg: 0,
      pitchDeg: 0,
    }
  }

  const positionTime = toFiniteNumber(state.positionTime) ?? nowMs
  const ageS = clamp(
    (nowMs - positionTime) / 1000,
    0,
    POSITION_SMOOTHING.MAX_EXTRAP_S,
  )
  const gain = extrapolationGain(state)
  const turnRateDeg = resolveEffectiveTurnRateDegPerS(state)
  const turnRad = clamp(
    ((turnRateDeg * Math.PI) / 180) * ageS * gain,
    -MAX_CTRV_TURN_RAD,
    MAX_CTRV_TURN_RAD,
  )
  const headingDeg = normalizeHeadingDeg(baseHeading + (turnRad * 180) / Math.PI)

  const velocityKt = Math.max(0, toFiniteNumber(state.velocity) ?? 0)
  const mps = velocityKt * KT_TO_MPS

  const rawRoll = toFiniteNumber(state.roll)
  let bankDeg = 0
  if (rawRoll != null) {
    bankDeg = clamp(rawRoll * 1.25, -40, 40)
  } else if (mps > 15 && Math.abs(turnRateDeg) >= MIN_CTRV_TURN_RATE_DEG_PER_S) {
    const omega = (turnRateDeg * Math.PI) / 180
    // Gentle 1.45x visual bank gain makes coordinated turns clearly readable
    // under the 27-degree isometric studio camera without feeling cartoonish.
    bankDeg = clamp(
      ((Math.atan2(mps * omega, GRAVITY_MPS2) * 180) / Math.PI) * 1.45,
      -36,
      36,
    )
  }

  const baroRateFpm = toFiniteNumber(state.baroRate ?? state.geomRate) ?? 0
  const climbMps = baroRateFpm * FPM_TO_MPS
  const pitchDeg =
    mps > 12 && Math.abs(baroRateFpm) > 60
      ? clamp((Math.atan2(climbMps, Math.max(mps, 30)) * 180 / Math.PI) * 1.9, -18, 18)
      : 0

  return { headingDeg, bankDeg, pitchDeg }
}

const approxMetersBetween = (a: any, b: any) => {
  const aLat = toFiniteNumber(a?.lat)
  const aLon = toFiniteNumber(a?.lon)
  const bLat = toFiniteNumber(b?.lat)
  const bLon = toFiniteNumber(b?.lon)
  if (aLat == null || aLon == null || bLat == null || bLon == null) return 0
  const avgLatRad = (((aLat + bLat) / 2) * Math.PI) / 180
  const north = (bLat - aLat) * METERS_PER_DEGREE_LAT
  const east = (bLon - aLon) * METERS_PER_DEGREE_LAT * Math.cos(avgLatRad)
  return Math.hypot(north, east)
}

const offsetMeters = (from: any, to: any) => {
  const fromLat = toFiniteNumber(from?.lat)
  const fromLon = toFiniteNumber(from?.lon)
  const toLat = toFiniteNumber(to?.lat)
  const toLon = toFiniteNumber(to?.lon)
  if (fromLat == null || fromLon == null || toLat == null || toLon == null) {
    return null
  }
  const avgLatRad = (((fromLat + toLat) / 2) * Math.PI) / 180
  return {
    north: (toLat - fromLat) * METERS_PER_DEGREE_LAT,
    east: (toLon - fromLon) * METERS_PER_DEGREE_LAT * Math.cos(avgLatRad),
  }
}

const hasSameRawPosition = (a: any, b: any) => {
  const aLat = toFiniteNumber(a?.lat)
  const aLon = toFiniteNumber(a?.lon)
  const bLat = toFiniteNumber(b?.lat)
  const bLon = toFiniteNumber(b?.lon)
  return aLat != null && aLon != null && aLat === bLat && aLon === bLon
}

const headingDelta = (a: unknown, b: unknown) => {
  const left = toFiniteNumber(a)
  const right = toFiniteNumber(b)
  if (left == null || right == null) return 180
  return Math.abs((((left - right) % 360) + 540) % 360 - 180)
}

// A live channel may replay its most recent fix while it waits for a fresh ADS-B
// observation. The replay's receipt time is new, but its geographic sample is
// not. Re-anchoring the projection clock to that receipt time visibly pulls a
// tracked aircraft backward. For steady airborne motion, also ignore a delayed
// non-identical fix that lands materially behind the existing prediction.
const shouldRetainPreviousPositionAnchor = (
  incoming: any,
  previous: any,
  nowMs: number,
) => {
  const previousPositionTime = toFiniteNumber(previous?.positionTime)
  if (previousPositionTime == null) return false
  if (hasSameRawPosition(incoming, previous)) return true
  if (incoming?.onGround || previous?.onGround) return false

  const speedKt = Math.max(
    0,
    toFiniteNumber(incoming?.velocity) ?? 0,
    toFiniteNumber(previous?.velocity) ?? 0,
  )
  // At slow speed, turns and position quantization are more important than a
  // small replay regression. Let normal low-pass filtering handle those fixes.
  if (speedKt < 80 || headingDelta(incoming?.track, previous?.track) > 35) {
    return false
  }

  const expected = computeTargetPosition(previous, nowMs)
  const residual = offsetMeters(expected, incoming)
  if (!residual) return false
  const trackRad = ((toFiniteNumber(previous?.track) ?? 0) * Math.PI) / 180
  const alongTrackMeters =
    residual.north * Math.cos(trackRad) + residual.east * Math.sin(trackRad)
  // Permit normal source jitter and up to 1.5 seconds of timing disagreement.
  const behindToleranceM = Math.max(180, speedKt * KT_TO_MPS * 1.5)
  return alongTrackMeters < -behindToleranceM
}

const retainPreviousPositionAnchor = (incoming: any, previous: any) => ({
  ...incoming,
  lat: previous.lat,
  lon: previous.lon,
  velocity: previous.velocity,
  track: previous.track,
  onGround: previous.onGround,
  positionTime: previous.positionTime,
  receiveTime: previous.receiveTime,
})

// Extrapolation gate: 0 below LOW_KT, 1 above HIGH_KT. Ground/taxi traffic is
// never dead-reckoned — it stops and turns unpredictably, so gs/track projection
// would push the marker the wrong way; the target collapses to the raw fix and
// the easing simply low-passes the ADS-B noise.
const extrapolationGain = (aircraft: any) => {
  if (aircraft?.onGround) return 0
  const velocity = Math.max(0, toFiniteNumber(aircraft?.velocity) ?? 0)
  return smoothstep(POSITION_SMOOTHING.LOW_KT, POSITION_SMOOTHING.HIGH_KT, velocity)
}

// Target = anchor projected forward by (anchor age, clamped) * gate. Exported
// for the offline smoothing harness (the intended position, before easing).
export const computeTargetPosition = (state: any, nowMs: number) => {
  const positionTime = toFiniteNumber(state?.positionTime) ?? nowMs
  const ageMs = clamp(nowMs - positionTime, 0, POSITION_SMOOTHING.MAX_EXTRAP_S * 1000)
  return projectAircraftPosition(state, ageMs * extrapolationGain(state))
}

const dispOf = (state: any) => {
  const lat = toFiniteNumber(state?.dispLat)
  const lon = toFiniteNumber(state?.dispLon)
  if (lat == null || lon == null) return null
  return { lat, lon }
}

export type MotionVisualOptions = {
  // `null` disables the regular acquisition catch-up. Tracked focal views use
  // this with a bounded display velocity, so a late fresh fix never teleports.
  maxCatchupM?: number | null
  // Limit the visible correction to a multiple of the aircraft's own speed.
  // This keeps late, large forward corrections physically legible at high zoom.
  maxVisualSpeedMultiplier?: number
}

// A new fix updates ONLY the anchor. The displayed position AND the easing
// clock carry over from the previous motion state so the marker never teleports
// and the low-pass filter stays continuous across fixes (resetting the clock per
// fix would starve the easing and leave the marker lagging behind).
//
// `prev` may be a full previous motion state (renderer: carries disp + clock) or
// a plain { lat, lon } visual position (focal/trace hooks: seed only). On first
// acquisition the displayed position seeds to the current target.
const deriveInitialVelocityDegPerS = (aircraft: any) => {
  const gain = extrapolationGain(aircraft)
  if (gain <= 0) return { vLat: 0, vLon: 0 }
  const velocity = Math.max(0, toFiniteNumber(aircraft?.velocity) ?? 0)
  const track = toFiniteNumber(aircraft?.track) ?? 0
  const lat = toFiniteNumber(aircraft?.lat) ?? 0
  if (!velocity) return { vLat: 0, vLon: 0 }
  const mps = velocity * KT_TO_MPS * gain
  const trackRad = (track * Math.PI) / 180
  const latRad = (lat * Math.PI) / 180
  const vLat = (mps * Math.cos(trackRad)) / METERS_PER_DEGREE_LAT
  const lonDiv = METERS_PER_DEGREE_LAT * Math.cos(latRad)
  const vLon = lonDiv === 0 ? 0 : (mps * Math.sin(trackRad)) / lonDiv
  return { vLat, vLon }
}

const deriveGroundTaxiHeadingDeg = (incoming: any, prev: any) => {
  if (!incoming?.onGround) return null
  const explicitHeading = toFiniteNumber(incoming?.trueHeading)
  if (explicitHeading != null) return normalizeHeadingDeg(explicitHeading)
  const residual = offsetMeters(prev, incoming)
  if (residual) {
    const distM = Math.hypot(residual.north, residual.east)
    if (distM >= 4 && distM <= 250) {
      return normalizeHeadingDeg((Math.atan2(residual.east, residual.north) * 180) / Math.PI)
    }
  }
  const prevDerived = toFiniteNumber(prev?.derivedGroundHeadingDeg)
  if (prevDerived != null) return prevDerived
  const track = toFiniteNumber(incoming?.track)
  return track != null ? normalizeHeadingDeg(track) : null
}

// Analytical critically-damped 2nd-order spring step (x'' + 2*w*x' + w^2*(x-target) = 0).
// Exact closed-form ODE flow -> strictly frame-rate independent (1 big step === N small steps
// for a steady target), never overshoots from rest, and guarantees C1 velocity continuity
// across incoming ADS-B fix corrections.
const stepCriticallyDampedSpring = (
  x: number,
  v: number,
  target: number,
  omega: number,
  dtS: number,
) => {
  if (dtS <= 0 || omega <= 0) return { x, v }
  const d = x - target
  const e = Math.exp(-omega * dtS)
  const c = v + omega * d
  return {
    x: target + (d + c * dtS) * e,
    v: (v - omega * c * dtS) * e,
  }
}

export const beginAircraftMotionState = (
  aircraft: any,
  nowMs = Date.now(),
  prev: any = null,
) => {
  const motionAircraft = shouldRetainPreviousPositionAnchor(aircraft, prev, nowMs)
    ? retainPreviousPositionAnchor(aircraft, prev)
    : aircraft
  const prevDispLat = toFiniteNumber(prev?.dispLat ?? prev?.lat)
  const prevDispLon = toFiniteNumber(prev?.dispLon ?? prev?.lon)
  const hasPrevDisp = prevDispLat != null && prevDispLon != null
  const seed = hasPrevDisp
    ? { lat: prevDispLat, lon: prevDispLon }
    : computeTargetPosition(motionAircraft, nowMs)
  const prevVelLat = toFiniteNumber(prev?.dispVelLat)
  const prevVelLon = toFiniteNumber(prev?.dispVelLon)
  const initialVel =
    hasPrevDisp && prevVelLat != null && prevVelLon != null
      ? { vLat: prevVelLat, vLon: prevVelLon }
      : hasPrevDisp
        ? { vLat: 0, vLon: 0 }
        : deriveInitialVelocityDegPerS(motionAircraft)
  const derivedGroundHeadingDeg = deriveGroundTaxiHeadingDeg(motionAircraft, prev)
  // Carry the easing clock when we have one; otherwise start it now.
  const prevStep = toFiniteNumber(prev?.lastStepMs)
  let estimatedTrackRate = toFiniteNumber(prev?.estimatedTrackRate) ?? 0
  if (
    !motionAircraft?.onGround &&
    toFiniteNumber(motionAircraft?.trackRate) == null &&
    prev &&
    !prev.onGround
  ) {
    const prevTime = toFiniteNumber(prev.positionTime)
    const nextTime = toFiniteNumber(motionAircraft.positionTime)
    const prevTrack = toFiniteNumber(prev.track)
    const nextTrack = toFiniteNumber(motionAircraft.track)
    const speedKt = toFiniteNumber(motionAircraft.velocity) ?? 0
    if (
      prevTime != null &&
      nextTime != null &&
      prevTrack != null &&
      nextTrack != null &&
      speedKt >= POSITION_SMOOTHING.HIGH_KT
    ) {
      const dtS = (nextTime - prevTime) / 1000
      if (dtS >= 0.5 && dtS <= 10) {
        const measuredRate = shortestSignedAngleDeg(prevTrack, nextTrack) / dtS
        if (Math.abs(measuredRate) <= 9) {
          estimatedTrackRate = clamp(
            estimatedTrackRate * 0.45 + measuredRate * 0.55,
            -MAX_TURN_RATE_DEG_PER_S,
            MAX_TURN_RATE_DEG_PER_S,
          )
        }
      } else if (dtS > 10) {
        estimatedTrackRate = 0
      }
    }
  } else if (motionAircraft?.onGround) {
    estimatedTrackRate = 0
  }
  return {
    ...motionAircraft,
    estimatedTrackRate,
    derivedGroundHeadingDeg,
    dispLat: seed.lat,
    dispLon: seed.lon,
    dispVelLat: initialVel.vLat,
    dispVelLon: initialVel.vLon,
    lastStepMs: prevStep ?? nowMs,
  }
}

// Advance the displayed position one frame toward the target and persist it back
// onto `state`. Uses an analytical critically-damped 2nd-order spring so both
// position and velocity remain continuous across fix updates while staying
// strictly frame-rate independent.
export const calculateAircraftVisualPosition = (
  state: any,
  nowMs = Date.now(),
  zoom?: unknown,
  options?: MotionVisualOptions,
) => {
  if (!state) return { lat: 0, lon: 0 }
  const target = computeTargetPosition(state, nowMs)

  const disp = dispOf(state) ?? target
  const lastStepMs = toFiniteNumber(state.lastStepMs) ?? nowMs
  const dtFrameS = Math.max(0, (nowMs - lastStepMs) / 1000)
  const baseTau = state.onGround
    ? POSITION_SMOOTHING.TAU_GROUND_S
    : tauForZoom(zoom ?? POSITION_SMOOTHING.ZOOM_HIGH)
  // omega = 2 / tau matches the ~90% settling feel of a 1st-order filter with
  // time constant tau while adding smooth C1 acceleration/deceleration.
  const omega = baseTau > 0 ? 2 / baseTau : 0

  // Catch-up clamp: pull the displayed position to within MAX_CATCHUP_M of the
  // target before easing, so ordinary map markers cannot lag arbitrarily far
  // behind. A tracked focal marker opts out and limits its displayed velocity
  // below, preserving a continuous camera motion through late source fixes.
  let baseLat = disp.lat
  let baseLon = disp.lon
  let velLat = toFiniteNumber(state.dispVelLat) ?? 0
  let velLon = toFiniteNumber(state.dispVelLon) ?? 0
  const errM = approxMetersBetween(disp, target)
  const maxCatchupM =
    options?.maxCatchupM === null
      ? Number.POSITIVE_INFINITY
      : Math.max(
          0,
          toFiniteNumber(options?.maxCatchupM) ?? POSITION_SMOOTHING.MAX_CATCHUP_M,
        )
  if (errM > maxCatchupM) {
    const keep = maxCatchupM / errM
    baseLat = target.lat + (disp.lat - target.lat) * keep
    baseLon = target.lon + (disp.lon - target.lon) * keep
    velLat = 0
    velLon = 0
  }

  let nextLat = baseLat
  let nextLon = baseLon
  let nextVelLat = velLat
  let nextVelLon = velLon
  if (dtFrameS > 0) {
    if (omega > 0) {
      const steppedLat = stepCriticallyDampedSpring(baseLat, velLat, target.lat, omega, dtFrameS)
      const steppedLon = stepCriticallyDampedSpring(baseLon, velLon, target.lon, omega, dtFrameS)
      nextLat = steppedLat.x
      nextLon = steppedLon.x
      nextVelLat = steppedLat.v
      nextVelLon = steppedLon.v
    } else {
      nextLat = target.lat
      nextLon = target.lon
      nextVelLat = 0
      nextVelLon = 0
    }
  }

  const speedMultiplier = toFiniteNumber(options?.maxVisualSpeedMultiplier)
  if (speedMultiplier != null && speedMultiplier > 0 && dtFrameS > 0) {
    const start =
      baseLat === disp.lat && baseLon === disp.lon
        ? disp
        : { lat: baseLat, lon: baseLon }
    const visualStepM = approxMetersBetween(start, { lat: nextLat, lon: nextLon })
    const speedMps = Math.max(0, toFiniteNumber(state?.velocity) ?? 0) * KT_TO_MPS
    const maxVisualStepM = speedMps * speedMultiplier * dtFrameS
    if (visualStepM > maxVisualStepM && maxVisualStepM > 0) {
      const ratio = maxVisualStepM / visualStepM
      nextLat = start.lat + (nextLat - start.lat) * ratio
      nextLon = start.lon + (nextLon - start.lon) * ratio
      nextVelLat = (nextLat - start.lat) / dtFrameS
      nextVelLon = (nextLon - start.lon) / dtFrameS
    }
  }

  state.dispLat = nextLat
  state.dispLon = nextLon
  state.dispVelLat = nextVelLat
  state.dispVelLon = nextVelLon
  state.lastStepMs = nowMs
  return { lat: nextLat, lon: nextLon }
}

// Read-only view of the current displayed position (no advance). Used by hit
// testing and off-cadence reads that must not double-step the easing.
export const peekAircraftDisplayedPosition = (state: any) => {
  const disp = dispOf(state)
  if (disp) return disp
  const lat = toFiniteNumber(state?.lat)
  const lon = toFiniteNumber(state?.lon)
  if (lat == null || lon == null) return null
  return { lat, lon }
}

// Keep the animation loop alive while the target is still advancing or the
// displayed position has not yet settled onto the target.
export const shouldAnimateAircraftVisualPosition = (
  state: any,
  nowMs = Date.now(),
) => {
  if (!state) return false
  const positionTime = toFiniteNumber(state?.positionTime)
  if (positionTime == null) return false

  const ageS = (nowMs - positionTime) / 1000
  const gain = extrapolationGain(state)
  const velocity = Math.max(0, toFiniteNumber(state?.velocity) ?? 0)
  // Target still moving forward this frame?
  if (velocity * gain > 0 && ageS < POSITION_SMOOTHING.MAX_EXTRAP_S) return true

  // Otherwise animate only until the displayed position settles onto the target.
  const disp = dispOf(state)
  if (!disp) return false
  const target = computeTargetPosition(state, nowMs)
  return approxMetersBetween(disp, target) > POSITION_SMOOTHING.SETTLE_EPSILON_M
}
