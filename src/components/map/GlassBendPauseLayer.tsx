import { useEffect } from "react";
import {
  pauseGlassBend,
  probeGlassBend,
  resumeGlassBend,
} from "@/components/ui/glass-solid/glassBend";
import { useMapInstance } from "./MapContext";

const PROBE_CHECK_MS = 5_000;

/** Glass panels stop bending the map while it pans or zooms, and bend again once it settles. */
export default function GlassBendPauseLayer() {
  const map = useMapInstance();

  useEffect(() => {
    if (!map?.on) return undefined;
    map.on("movestart zoomstart", pauseGlassBend);
    map.on("moveend zoomend", resumeGlassBend);
    const probe = window.setInterval(probeGlassBend, PROBE_CHECK_MS);
    return () => {
      window.clearInterval(probe);
      map.off("movestart zoomstart", pauseGlassBend);
      map.off("moveend zoomend", resumeGlassBend);
      resumeGlassBend();
    };
  }, [map]);

  return null;
}
