import { clamp } from "@/utils/math";

type ContextTileRecord = Record<string, any>;
type ContextTile = {
  z: number;
  x: number;
  y: number;
};

const WEB_MERCATOR_MAX_LAT = 85.05112878;

const numberOrNull = (value: unknown) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

function longitudeToTileX(lon: number, z: number) {
  return Math.floor(((lon + 180) / 360) * 2 ** z);
}

function latitudeToTileY(lat: number, z: number) {
  const safeLat = clamp(lat, -WEB_MERCATOR_MAX_LAT, WEB_MERCATOR_MAX_LAT);
  const latRad = (safeLat * Math.PI) / 180;
  return Math.floor(
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) *
      2 ** z,
  );
}

export function getContextTilesForBounds({
  bounds,
  zoom,
  maxTiles = 24,
}: ContextTileRecord = {}) {
  if (!bounds) return [];
  const rawZoom = numberOrNull(zoom);
  if (rawZoom == null) return [];
  const z = clamp(Math.trunc(rawZoom), 4, 10);
  const west = numberOrNull(bounds.getWest?.() ?? bounds.west);
  const east = numberOrNull(bounds.getEast?.() ?? bounds.east);
  const south = numberOrNull(bounds.getSouth?.() ?? bounds.south);
  const north = numberOrNull(bounds.getNorth?.() ?? bounds.north);
  if (west == null || east == null || south == null || north == null) return [];

  const minX = clamp(longitudeToTileX(Math.min(west, east), z), 0, 2 ** z - 1);
  const maxX = clamp(longitudeToTileX(Math.max(west, east), z), 0, 2 ** z - 1);
  const minY = clamp(latitudeToTileY(Math.max(south, north), z), 0, 2 ** z - 1);
  const maxY = clamp(latitudeToTileY(Math.min(south, north), z), 0, 2 ** z - 1);
  const tiles: ContextTile[] = [];
  for (let x = minX; x <= maxX; x += 1) {
    for (let y = minY; y <= maxY; y += 1) {
      tiles.push({ z, x, y });
      if (tiles.length >= maxTiles) return tiles;
    }
  }
  return tiles;
}
