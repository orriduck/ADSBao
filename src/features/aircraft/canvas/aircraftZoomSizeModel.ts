// Zoom-dependent aircraft glyph size.
//
// Each glyph is the larger of two sizes, blended with a soft maximum so the
// hand-over is smooth:
// - a visibility floor that grows from 15 px (zoom 9) to 24 px (zoom 13) for an
//   A320-class airframe, scaled by sqrt(extent / A320) so a heavy still reads
//   bigger than a light single when zoomed out;
// - the airframe's real size on the map (extent in metres / metres per pixel).
// Close to the ground the real size takes over; the result is clamped to
// [minPx, maxPx] so a glyph never disappears or covers the map.

const WEB_MERCATOR_M_PER_PX_AT_ZOOM_0 = 156_543.033_92;

export const AIRCRAFT_ZOOM_SIZE_CURVE = Object.freeze({
  referenceExtentM: 39.5,
  floorZoomOut: 9,
  floorZoomIn: 13,
  floorPxZoomedOut: 15,
  floorPxZoomedIn: 24,
  classExponent: 0.5,
  minClassFactor: 0.7,
  maxClassFactor: 1.4,
  softMaxPower: 6,
  minPx: 12,
  maxPx: 96,
});

export const AIRCRAFT_MIN_HIT_RADIUS_PX = Object.freeze({
  finePointer: 17,
  coarsePointer: 22,
});

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

const smoothstep = (edge0: number, edge1: number, x: number) => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

export function metersPerPixel(latDeg: number, zoom: number) {
  const lat = clamp(Number.isFinite(latDeg) ? latDeg : 0, -85, 85);
  return (
    (WEB_MERCATOR_M_PER_PX_AT_ZOOM_0 * Math.cos((lat * Math.PI) / 180)) /
    2 ** zoom
  );
}

export function resolveAircraftFloorPx(zoom: number) {
  const c = AIRCRAFT_ZOOM_SIZE_CURVE;
  const t = smoothstep(c.floorZoomOut, c.floorZoomIn, zoom);
  return c.floorPxZoomedOut + (c.floorPxZoomedIn - c.floorPxZoomedOut) * t;
}

export function resolveAircraftClassFactor(extentM: number) {
  const c = AIRCRAFT_ZOOM_SIZE_CURVE;
  return clamp(
    (extentM / c.referenceExtentM) ** c.classExponent,
    c.minClassFactor,
    c.maxClassFactor,
  );
}

/**
 * Per-frame sizer: zoom and latitude are fixed for one draw, so the floor and
 * metres-per-pixel are computed once and each aircraft costs a few multiplies.
 */
export function createAircraftSizer(zoom: unknown, latDeg: unknown) {
  const c = AIRCRAFT_ZOOM_SIZE_CURVE;
  const z = Number.isFinite(Number(zoom)) ? Number(zoom) : c.floorZoomIn;
  const floorPx = resolveAircraftFloorPx(z);
  const pxPerMeter = 1 / metersPerPixel(Number(latDeg), z);
  const p = c.softMaxPower;
  return (extentM: number) => {
    const extent =
      Number.isFinite(extentM) && extentM > 0 ? extentM : c.referenceExtentM;
    const floor = floorPx * resolveAircraftClassFactor(extent);
    const real = extent * pxPerMeter;
    return clamp((floor ** p + real ** p) ** (1 / p), c.minPx, c.maxPx);
  };
}

export function resolveAircraftDisplayPx(
  extentM: number,
  zoom: number,
  latDeg: number,
) {
  return createAircraftSizer(zoom, latDeg)(extentM);
}

export function resolveAircraftHitRadiusPx(displayPx: number, coarsePointer: boolean) {
  const min = coarsePointer
    ? AIRCRAFT_MIN_HIT_RADIUS_PX.coarsePointer
    : AIRCRAFT_MIN_HIT_RADIUS_PX.finePointer;
  return Math.max(min, displayPx / 2);
}

/**
 * Raster size for a silhouette sprite: half-octave steps at or above the drawn
 * size, so sprites stay sharp while the cache holds only a few sizes per icon.
 */
export function resolveAircraftSpriteRasterPx(displayPx: number) {
  const px = Math.max(1, displayPx);
  return Math.round(2 ** (Math.ceil(Math.log2(px) * 2 - 1e-9) / 2) * 10) / 10;
}
