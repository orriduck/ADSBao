import { useEffect } from "react";
import { AIRPORT_MAP_PANES } from "@/config/airportMap";
import { pickVisibleMapLabels } from "@/models/airport/mapLabelVisibility";
import {
  isMapInteracting,
  subscribeMapInteractionGate,
} from "@/mechanisms/map/mapInteractionGate";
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
    const scheduleImmediate = (allowDuringInteraction = false) => {
      if (!allowDuringInteraction && isMapInteracting(map)) return;
      if (frame) window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        if (!allowDuringInteraction && isMapInteracting(map)) return;
        layoutMapBadges(map);
      });
    };

    const handleSettle = () => scheduleImmediate(true);
    const handleMutation = () => scheduleImmediate(false);

    scheduleImmediate(true);
    const unsubscribeGate = subscribeMapInteractionGate(map, {
      onSettle: handleSettle,
    });
    map.on("resize layeradd layerremove", handleMutation);
    const pane = map.getPane(AIRPORT_MAP_PANES.badge.name);
    const observer = pane ? new MutationObserver(handleMutation) : null;
    observer?.observe(pane, {
      attributes: true,
      attributeFilter: ["class"],
      childList: true,
      characterData: true,
      subtree: true,
    });

    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      observer?.disconnect();
      unsubscribeGate();
      map.off("resize layeradd layerremove", handleMutation);
      resetMapBadges(map);
    };
  }, [map, refreshKey]);

  return null;
}

function layoutMapBadges(map: any) {
  const pane = map.getPane(AIRPORT_MAP_PANES.badge.name);
  if (!pane) return;

  const elements = Array.from(pane.querySelectorAll(BADGE_SELECTOR)) as HTMLElement[];
  if (elements.length === 0) return;

  // Phase 1: Batch clear previous hidden flags before any geometric read
  for (let i = 0; i < elements.length; i += 1) {
    if ("mapBadgeHidden" in elements[i].dataset) {
      delete elements[i].dataset.mapBadgeHidden;
    }
  }

  // Phase 2: Batch read bounding rects (single layout pass, zero getComputedStyle calls)
  const badges: Array<{ element: HTMLElement; priority: number; box: DOMRect }> = [];
  for (let i = 0; i < elements.length; i += 1) {
    const element = elements[i];
    const box = element.getBoundingClientRect();
    if (box.width > 0 && box.height > 0) {
      badges.push({
        element,
        priority: badgePriority(element),
        box,
      });
    }
  }

  // Phase 3: Batch write hidden flags
  const visible = new Set(pickVisibleMapLabels(badges));
  for (let i = 0; i < badges.length; i += 1) {
    if (!visible.has(badges[i])) {
      badges[i].element.dataset.mapBadgeHidden = "true";
    }
  }
}

function resetMapBadges(map: any) {
  const pane = map?.getPane?.(AIRPORT_MAP_PANES.badge.name);
  if (!pane) return;
  pane.querySelectorAll(BADGE_SELECTOR).forEach((element: Element) => {
    delete (element as HTMLElement).dataset.mapBadgeHidden;
  });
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
