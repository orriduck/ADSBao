import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import L from "leaflet";
import { useMapInstance } from "./MapContext";
import { subscribeAircraftMotionFrame } from "./aircraftMotionFrameLoop";
import {
  isUserLocationGliding,
  userLocationGlidePosition,
} from "@/features/airport/map/userLocationGlideModel";

const USER_LOCATION_ICON_SIZE_PX = 18;

export default function UserLocationMarker({
  location = null,
  glideRef = null,
}: Record<string, any>) {
  const map = useMapInstance();
  const markerRef = useRef(null);
  const locationLat = location?.lat;
  const locationLon = location?.lon;
  const headingDeg = useMemo(() => {
    const numeric = Number(location?.headingDeg);
    if (!Number.isFinite(numeric) || numeric < 0) return null;
    return ((numeric % 360) + 360) % 360;
  }, [location?.headingDeg]);
  const [container] = useState(() => {
    if (typeof document === "undefined") return null;
    const el = document.createElement("div");
    el.style.cssText = "position:relative;width:18px;height:18px";
    return el;
  });

  const hasLocation = locationLat != null && locationLon != null;
  const initialLatLngRef = useRef(null);
  initialLatLngRef.current = hasLocation ? [locationLat, locationLon] : null;

  useEffect(() => {
    if (!map || !container || !hasLocation) {
      return undefined;
    }
    // A remount race (explorer-context split + realtime resubscribe churn) can
    // run this effect against a map that is mid-teardown / not laid out, where
    // marker.addTo() throws on a missing markerPane and crashes the map subtree.
    // Skip this transient mount; the effect re-runs with a settled map.
    if (
      (map as any)._loaded !== true ||
      typeof map.getPane !== "function" ||
      !map.getPane("markerPane")
    ) {
      return undefined;
    }

    const marker = L.marker(initialLatLngRef.current, {
      interactive: false,
      autoPanOnFocus: false,
      keyboard: false,
      zIndexOffset: 900,
      icon: L.divIcon({
        className: "user-location-leaflet-icon",
        html: container,
        iconSize: [USER_LOCATION_ICON_SIZE_PX, USER_LOCATION_ICON_SIZE_PX],
        iconAnchor: [
          USER_LOCATION_ICON_SIZE_PX / 2,
          USER_LOCATION_ICON_SIZE_PX / 2,
        ],
      }),
    }).addTo(map);
    markerRef.current = marker;

    return () => {
      marker.remove();
      markerRef.current = null;
    };
  }, [map, container, hasLocation]);

  useEffect(() => {
    const marker = markerRef.current;
    if (!marker || locationLat == null || locationLon == null) return undefined;
    const glideTarget = () => {
      const glide = glideRef?.current;
      return glide && glide.to.lat === locationLat && glide.to.lon === locationLon
        ? glide
        : null;
    };
    if (!glideRef) {
      marker.setLatLng([locationLat, locationLon]);
      return undefined;
    }
    return subscribeAircraftMotionFrame((now) => {
      const glide = glideTarget();
      const position = glide ? userLocationGlidePosition(glide, now) : null;
      marker.setLatLng(
        position ? [position.lat, position.lon] : [locationLat, locationLon],
      );
      return isUserLocationGliding(glide, now);
    });
  }, [glideRef, locationLat, locationLon, map, hasLocation]);

  if (!container || !location) return null;

  return createPortal(
    <div className="user-location-marker" aria-label="Current location">
      {headingDeg == null ? null : (
        <span
          className="user-location-marker__heading-beam"
          aria-hidden="true"
          style={{ transform: `translate(-50%, -50%) rotate(${headingDeg}deg)` }}
        />
      )}
      <span className="user-location-marker__diamond" aria-hidden="true" />
    </div>,
    container,
  );
}
