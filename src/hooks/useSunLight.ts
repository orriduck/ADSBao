import { useEffect, useState } from "react";
import { subscribeMapInteractionGate } from "@/mechanisms/map/mapInteractionGate";
import {
  SUN_LIGHT_REFRESH_MS,
  resolveSunAreaKey,
  resolveSunLight,
  resolveSunTimeOverride,
} from "@/models/airport/sunLightModel";
import type { SunPosition } from "@/models/airport/sunPositionModel";

/**
 * Sun over the map centre. Recomputed once a minute and when the centre moves
 * into a new area, never per frame. `?sunTime=<ISO instant>` freezes the time.
 */
export function useSunLight(map: any): SunPosition | null {
  const [sun, setSun] = useState<SunPosition | null>(null);

  useEffect(() => {
    if (!map || typeof map.getCenter !== "function") return undefined;
    const override =
      typeof window === "undefined"
        ? null
        : resolveSunTimeOverride(window.location.search);
    let areaKey = "";

    const update = (force: boolean) => {
      const center = map.getCenter?.();
      if (!center) return;
      const key = resolveSunAreaKey(center.lat, center.lng);
      if (!force && key === areaKey) return;
      areaKey = key;
      const next = resolveSunLight(override ?? new Date(), center.lat, center.lng);
      setSun((prev) =>
        prev &&
        next &&
        prev.azimuthDeg === next.azimuthDeg &&
        prev.elevationDeg === next.elevationDeg
          ? prev
          : next,
      );
    };

    update(true);
    const unsubscribeGate = subscribeMapInteractionGate(map, {
      onSettle: () => update(false),
    });
    const timer = override
      ? 0
      : window.setInterval(() => update(true), SUN_LIGHT_REFRESH_MS);

    return () => {
      unsubscribeGate();
      if (timer) window.clearInterval(timer);
    };
  }, [map]);

  return sun;
}
