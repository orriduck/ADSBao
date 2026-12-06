import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import L from "leaflet";
import { useMapInstance } from "./MapContext";
import { AIRPORT_MAP_PANES } from "../../config/airportMap";
import { ensureAirportMapPane } from "@/mechanisms/map/mapPane";
import {
  safeAddToMap,
  safeRemoveFromMap,
} from "@/mechanisms/map/leafletLayerSafety";
import { AirportLabelBadge } from "@/components/ui/AirportLabelBadge";
import { airportDisplayCode } from "@/utils/airport";

export default function AirportMarker({
  lat,
  lon,
  icao = "",
  airport = null,
}: {
  lat?: number | null;
  lon?: number | null;
  icao?: string;
  airport?: Record<string, any> | null;
}) {
  const map = useMapInstance();
  const markerRef = useRef(null);
  const [container] = useState(() =>
    typeof document !== "undefined" ? document.createElement("div") : null,
  );

  useEffect(() => {
    if (!map || !map.getContainer || !lat || !lon || !container)
      return undefined;
    const marker = safeAddToMap(
      L.marker([lat, lon], {
        interactive: false,
        autoPanOnFocus: false,
        keyboard: false,
        icon: L.divIcon({
          className: "",
          html: container,
          iconSize: [120, 34],
          iconAnchor: [0, -8],
        }),
        pane: ensureAirportMapPane(map, AIRPORT_MAP_PANES.badge),
      }),
      map,
      { label: "AirportMarker" },
    );
    if (!marker) return undefined;
    markerRef.current = marker;
    return () => {
      safeRemoveFromMap(marker, map);
      markerRef.current = null;
    };
  }, [map, lat, lon, container]);

  if (!container) return null;

  const code = airportDisplayCode({ ...airport, icao });
  const details = [];
  const approachCount = Number(airport?.approachCount);
  if (Number.isFinite(approachCount) && approachCount > 0) {
    details.push({ key: "app", label: "APP", value: approachCount });
  }

  return createPortal(
    <AirportLabelBadge code={code} details={details} />,
    container,
  );
}
