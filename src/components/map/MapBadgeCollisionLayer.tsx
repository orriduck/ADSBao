import { useEffect } from "react";
import { AIRPORT_MAP_PANES } from "@/config/airportMap";
import { pickVisibleMapLabels } from "@/features/airport/map/mapLabelVisibility";
import { useMapInstance } from "./MapContext";

const BADGE_SELECTOR = '[data-map-badge="true"]';

export default function MapBadgeCollisionLayer({
  refreshKey = "",
}: {
  refreshKey?: string;
}) {
  const map = useMapInstance();

  useEffect(() => {
    if (!map?.getContainer || !map?.getPane) return undefined;

    let frame = 0;
    let settleTimer = 0;
    const scheduleImmediate = () => {
      if (settleTimer) {
        window.clearTimeout(settleTimer);
        settleTimer = 0;
      }
      if (frame) window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        layoutMapBadges(map);
      });
    };
    // Debounce high-frequency zoomend/moveend bursts (e.g. continuous trackpad
    // pinch) so forced DOM getBoundingClientRect() reflows never stall frames.
    const scheduleSettled = () => {
      if (settleTimer) window.clearTimeout(settleTimer);
      settleTimer = window.setTimeout(scheduleImmediate, 100);
    };

    scheduleImmediate();
    map.on("zoomend moveend", scheduleSettled);
    map.on("resize layeradd layerremove", scheduleImmediate);
    const pane = map.getPane(AIRPORT_MAP_PANES.badge.name);
    const observer = pane ? new MutationObserver(scheduleImmediate) : null;
    observer?.observe(pane, {
      attributes: true,
      attributeFilter: ["class"],
      childList: true,
      characterData: true,
      subtree: true,
    });

    return () => {
      if (settleTimer) window.clearTimeout(settleTimer);
      if (frame) window.cancelAnimationFrame(frame);
      observer?.disconnect();
      map.off("zoomend moveend", scheduleSettled);
      map.off("resize layeradd layerremove", scheduleImmediate);
      resetMapBadges(map);
    };
  }, [map, refreshKey]);

  return null;
}

function layoutMapBadges(map: any) {
  resetMapBadges(map);
  const pane = map.getPane(AIRPORT_MAP_PANES.badge.name);
  if (!pane) return;

  const badges = Array.from(pane.querySelectorAll(BADGE_SELECTOR))
    .map((element) => element as HTMLElement)
    .filter(isVisibleBadge)
    .map((element) => ({
      element,
      priority: badgePriority(element),
      box: element.getBoundingClientRect(),
    }))
    .filter((badge) => badge.box.width > 0 && badge.box.height > 0);

  const visible = new Set(pickVisibleMapLabels(badges));
  for (const badge of badges) {
    if (!visible.has(badge)) badge.element.dataset.mapBadgeHidden = "true";
  }
}

function resetMapBadges(map: any) {
  const pane = map?.getPane?.(AIRPORT_MAP_PANES.badge.name);
  if (!pane) return;
  pane.querySelectorAll(BADGE_SELECTOR).forEach((element: Element) => {
    delete (element as HTMLElement).dataset.mapBadgeHidden;
  });
}

function isVisibleBadge(badge: HTMLElement) {
  const style = window.getComputedStyle(badge);
  return style.display !== "none" && style.visibility !== "hidden";
}

function badgePriority(element: HTMLElement) {
  const marker = element.closest(".leaflet-marker-icon");
  if (marker && Array.from(marker.classList).some((name) => name.endsWith("--selected"))) {
    return 100;
  }
  const type = element.dataset.mapBadgeType || "";
  if (type === "airport") return 90;
  if (type === "nearby-airport") return 70;
  if (type === "reporting-point") return 60;
  if (type === "candidate-spot") return 60;
  if (type === "navaid") return 60;
  return 50;
}
