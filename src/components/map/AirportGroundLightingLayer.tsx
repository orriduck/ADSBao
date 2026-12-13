import { useEffect, useMemo, useRef } from "react";
import { buildRunwayLightingScene } from "@/models/airport/runwayGroundLightingModel";
import {
  attachRunwayGroundLightingCanvas,
  type RunwayGroundLightingHandle,
} from "./controllers/runwayGroundLightingController";
import { useMapInstance } from "./MapContext";

// Single unified optical runway & taxiway lighting layer for night mode.
// Works seamlessly across ALL zoom levels (regional optical ribbons ->
// pinpoint HIRL edge/caution/centerline/threshold/endbar + ALS + sequenced
// "rabbit" strobes + REIL + PAPI + blue/green taxiways) with zero SVG DOM
// bloat and zero hard zoom pop-in.
export default function AirportGroundLightingLayer({
  runwayMap = null,
  surfaceMap = null,
  nearbyAirports = [],
  theme = "dark",
  enabled = true,
  activeRunways = null,
}: Record<string, any>) {
  const map = useMapInstance();
  const handleRef = useRef<RunwayGroundLightingHandle | null>(null);
  const lightsVisible = Boolean(enabled) && theme === "dark";

  const activeRunwaySignature = activeRunways?.signature || "none";
  const scene = useMemo(
    () =>
      lightsVisible
        ? buildRunwayLightingScene({
            runwayMap,
            surfaceMap,
            nearbyAirports,
            activeRunways,
          })
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lightsVisible, runwayMap, surfaceMap, nearbyAirports, activeRunwaySignature],
  );

  const sceneRef = useRef(scene);
  sceneRef.current = scene;

  useEffect(() => {
    if (!map || !lightsVisible || !sceneRef.current) return undefined;
    const handle = attachRunwayGroundLightingCanvas(map, sceneRef.current);
    handleRef.current = handle;
    return () => {
      handle?.cleanup();
      if (handleRef.current === handle) {
        handleRef.current = null;
      }
    };
  }, [map, lightsVisible]);

  useEffect(() => {
    if (!scene) return;
    handleRef.current?.updateScene(scene);
  }, [scene]);

  return null;
}
