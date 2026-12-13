import assert from "node:assert/strict";

import {
  resolveAircraftColorKey,
  buildAircraftDrawDescriptor,
  buildDrawList,
  pickAircraftAtPoint,
  type DescriptorContext,
} from "@/models/aircraft/aircraftCanvasModel";
import {
  colorFor,
  type AircraftCanvasPalette,
} from "@/mechanisms/canvas/aircraftCanvasDraw";
import { DEPARTURE, ARRIVAL } from "@/utils/aircraftMovement";
import { test } from "vitest";

test("aircraftCanvasModel", async () => {
  const baseCtx: DescriptorContext = {
    selected: false,
    focal: false,
    matchesFilters: true,
    selectionActive: false,
    traceActive: false,
    showCallsigns: true,
  };

  // ── resolveAircraftColorKey ──────────────────────────────────────────────
  assert.equal(resolveAircraftColorKey({ onGround: true }, true), "ground");
  assert.equal(resolveAircraftColorKey({}, false), "unknown");
  assert.equal(
    resolveAircraftColorKey({ movement: DEPARTURE }, true),
    "departure",
  );
  assert.equal(resolveAircraftColorKey({ movement: ARRIVAL }, true), "arrival");
  // onGround wins over movement.
  assert.equal(
    resolveAircraftColorKey({ onGround: true, movement: DEPARTURE }, true),
    "ground",
  );

  // ── kind: dot / silhouette / focal ───────────────────────────────────────
  // Slow traffic (< 30kt), not focal → dot.
  assert.equal(
    buildAircraftDrawDescriptor(
      { icao24: "SLOW", velocity: 5 },
      baseCtx,
    ).kind,
    "dot",
  );
  // A known type at speed resolves a silhouette sprite.
  const sil = buildAircraftDrawDescriptor(
    { icao24: "UAL1", type: "A320", velocity: 220, track: 90 },
    baseCtx,
  );
  assert.equal(sil.kind, "silhouette");
  assert.ok(sil.iconSrc.length > 0);
  assert.equal(sil.headingDeg, 90);
  // Focal target never collapses to the dot, even at zero speed.
  assert.notEqual(
    buildAircraftDrawDescriptor(
      { icao24: "FOCAL", velocity: 0 },
      { ...baseCtx, focal: true },
    ).kind,
    "dot",
  );

  // ── showLabel logic ──────────────────────────────────────────────────────
  // selected always labels.
  assert.equal(
    buildAircraftDrawDescriptor(
      { icao24: "A", velocity: 5 },
      { ...baseCtx, selected: true, showCallsigns: false },
    ).showLabel,
    true,
  );
  // focal always labels.
  assert.equal(
    buildAircraftDrawDescriptor(
      { icao24: "A", velocity: 5 },
      { ...baseCtx, focal: true, showCallsigns: false },
    ).showLabel,
    true,
  );
  // callsigns off → no label (when not selected/focal).
  assert.equal(
    buildAircraftDrawDescriptor(
      { icao24: "A", velocity: 200, type: "A320" },
      { ...baseCtx, showCallsigns: false },
    ).showLabel,
    false,
  );
  // trace mode suppresses ambient labels.
  assert.equal(
    buildAircraftDrawDescriptor(
      { icao24: "A", velocity: 200, type: "A320" },
      { ...baseCtx, traceActive: true },
    ).showLabel,
    false,
  );
  // filtered-out (not selected) → dimmed + no label.
  const dimmed = buildAircraftDrawDescriptor(
    { icao24: "A", velocity: 200, type: "A320" },
    { ...baseCtx, matchesFilters: false },
  );
  assert.equal(dimmed.showLabel, false);
  assert.ok(dimmed.opacity < 1);
  // matching → full opacity.
  assert.equal(
    buildAircraftDrawDescriptor(
      { icao24: "A", velocity: 200, type: "A320" },
      baseCtx,
    ).opacity,
    1,
  );
  assert.equal(
    buildAircraftDrawDescriptor(
      { icao24: "A", velocity: 5, _airportGroundTrafficSecondary: true },
      baseCtx,
    ).opacity,
    0.1,
  );
  assert.equal(
    buildAircraftDrawDescriptor(
      { icao24: "A", velocity: 5, _airportGroundTrafficSecondary: true },
      { ...baseCtx, selected: true },
    ).opacity,
    1,
  );
  assert.equal(
    buildAircraftDrawDescriptor(
      { icao24: "A", velocity: 200, _airportGroundTrafficSecondary: true },
      baseCtx,
    ).opacity,
    1,
  );

  // ── label fallback ───────────────────────────────────────────────────────
  assert.equal(
    buildAircraftDrawDescriptor({ icao24: "ABC123", velocity: 5 }, baseCtx).label,
    "ABC123",
  );
  assert.equal(
    buildAircraftDrawDescriptor(
      { icao24: "ABC123", callsign: "UAL5 ", velocity: 5 },
      baseCtx,
    ).label,
    "UAL5",
  );

  // ── buildDrawList ────────────────────────────────────────────────────────
  const list = buildDrawList(
    [
      { icao24: "AAA", velocity: 200, type: "A320" },
      { icao24: "BBB", velocity: 5 },
      {}, // no identity → skipped
    ],
    {
      selectedId: "AAA",
      focalId: "BBB",
      selectionActive: false,
      traceActive: false,
      showCallsigns: true,
      matchesFilters: () => true,
    },
  );
  assert.equal(list.length, 2);
  assert.equal(list[0].id, "AAA");
  assert.equal(list[0].selected, true);
  assert.equal(list[1].id, "BBB");
  assert.equal(list[1].focal, true);
  // BBB is slow but focal → not a dot.
  assert.notEqual(list[1].kind, "dot");

  // ── pickAircraftAtPoint ──────────────────────────────────────────────────
  const pts = [
    { id: "near", x: 100, y: 100 },
    { id: "far", x: 300, y: 300 },
  ];
  assert.equal(pickAircraftAtPoint(pts, 104, 103, 17), "near");
  assert.equal(pickAircraftAtPoint(pts, 100, 100, 17), "near");
  // Outside the radius → miss.
  assert.equal(pickAircraftAtPoint(pts, 140, 140, 17), null);
  // Empty list → null.
  assert.equal(pickAircraftAtPoint([], 0, 0, 17), null);
  // Overlap: later (visually-on-top) point wins a tie at equal distance.
  assert.equal(
    pickAircraftAtPoint(
      [
        { id: "under", x: 50, y: 50 },
        { id: "over", x: 50, y: 50 },
      ],
      50,
      50,
      17,
    ),
    "over",
  );

  // Per-point radius: a large real-size glyph is hittable on its wingtip.
  assert.equal(
    pickAircraftAtPoint([{ id: "heavy", x: 0, y: 0, radius: 30 }], 25, 0, 17),
    "heavy",
  );
  assert.equal(
    pickAircraftAtPoint([{ id: "light", x: 0, y: 0, radius: 17 }], 25, 0, 30),
    null,
  );

  // ── extentM: real airframe size drives the zoom size curve ───────────────
  assert.ok(
    buildAircraftDrawDescriptor({ icao24: "a", type: "B744", velocity: 400 }, baseCtx).extentM >
      buildAircraftDrawDescriptor({ icao24: "b", type: "C172", velocity: 100 }, baseCtx).extentM,
  );
  assert.ok(
    buildAircraftDrawDescriptor({ icao24: "c", onGround: true, velocity: 0 }, baseCtx).extentM > 0,
  );

  // ── colorFor: target emphasis precedence ─────────────────────────────────
  // PRIMARY (focal) → orange accent, SECONDARY (selected) → high-contrast
  // neutral, else movement tone; focal outranks selected when a plane is both
  // the page subject and the clicked marker.
  const palette = {
    departure: "dep",
    arrival: "arr",
    ground: "gnd",
    unknown: "unk",
    focal: "orange",
    selected: "neutral",
  } as unknown as AircraftCanvasPalette;
  const drawn = (over: Partial<Record<string, unknown>>) =>
    ({
      colorKey: "departure",
      focal: false,
      selected: false,
      ...over,
    }) as any;
  assert.equal(colorFor(drawn({}), palette), "dep");
  assert.equal(colorFor(drawn({ selected: true }), palette), "neutral");
  assert.equal(colorFor(drawn({ focal: true }), palette), "orange");
  // focal wins even when also selected.
  assert.equal(
    colorFor(drawn({ focal: true, selected: true }), palette),
    "orange",
  );
  // ground keeps its neutral tone when neither target flag is set.
  assert.equal(colorFor(drawn({ colorKey: "ground" }), palette), "gnd");

  console.log("aircraftCanvasModel.test.ts passed");
});
