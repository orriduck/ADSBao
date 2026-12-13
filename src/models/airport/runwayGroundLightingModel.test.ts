import assert from "node:assert/strict";
import { test } from "vitest";
import {
  buildRunwayLightingScene,
  resolveRunwayLodWeights,
  runwayEdgeGapPx,
  strobeFlashEnvelope,
} from "@/models/airport/runwayGroundLightingModel";
import { runwayEndKey } from "@/models/airport/activeRunwayModel";

const SFO_RUNWAY_MAP = {
  airport: "KSFO",
  runways: [
    {
      id: "10L/28R",
      widthFt: 200,
      ends: [
        { ident: "10L", lat: 37.6287, lon: -122.3934 },
        { ident: "28R", lat: 37.6135, lon: -122.3571 },
      ],
      centerline: {
        type: "Feature",
        geometry: {
          type: "LineString",
          coordinates: [
            [-122.3934, 37.6287],
            [-122.3571, 37.6135],
          ],
        },
        properties: { id: "10L/28R" },
      },
    },
    {
      id: "01R/19L",
      widthFt: 200,
      ends: [
        { ident: "01R", lat: 37.6095, lon: -122.3788 },
        { ident: "19L", lat: 37.6305, lon: -122.3698 },
      ],
      centerline: {
        type: "Feature",
        geometry: {
          type: "LineString",
          coordinates: [
            [-122.3788, 37.6095],
            [-122.3698, 37.6305],
          ],
        },
        properties: { id: "01R/19L" },
      },
    },
  ],
};

test("buildRunwayLightingScene emits unified active/standby, ALS, PAPI, nearby ribbons, and taxiways", () => {
  const end28R = runwayEndKey("10L/28R", "28R");
  const activeRunways = {
    source: "traffic" as const,
    signature: "10L/28R:28R",
    activeRunwayIds: new Set(["10L/28R"]),
    activeEndKeys: new Set([end28R]),
    endsByKey: {
      [end28R]: {
        runwayId: "10L/28R",
        ident: "28R",
        active: true,
        role: "arrival" as const,
        arrivalCount: 4,
        departureCount: 0,
        headwindKt: 8,
        inboundHeadingDeg: 284,
      },
    },
  };

  const nearbyAirports = [
    {
      icao: "KSFO",
      runwayMap: SFO_RUNWAY_MAP, // duplicate of focal — must be deduplicated
    },
    {
      icao: "KOAK",
      runwayMap: {
        airport: "KOAK",
        runways: [
          {
            id: "12/30",
            widthFt: 150,
            ends: [
              { ident: "12", lat: 37.731, lon: -122.244 },
              { ident: "30", lat: 37.711, lon: -122.216 },
            ],
            centerline: {
              type: "Feature",
              geometry: {
                type: "LineString",
                coordinates: [
                  [-122.244, 37.731],
                  [-122.216, 37.711],
                ],
              },
            },
          },
        ],
      },
    },
  ];

  const surfaceMap = {
    airport: "KSFO",
    features: {
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          geometry: {
            type: "LineString",
            coordinates: [
              [-122.39, 37.625],
              [-122.385, 37.623],
            ],
          },
          properties: { id: "twy-a", kind: "taxiway", ref: "A" },
        },
      ],
    },
  };

  const scene = buildRunwayLightingScene({
    runwayMap: SFO_RUNWAY_MAP,
    surfaceMap,
    nearbyAirports,
    activeRunways,
  });

  // 2 focal runways + 1 nearby KOAK runway (focal KSFO not duplicated)
  assert.equal(scene.ribbons.length, 3);
  const activeRibbon = scene.ribbons.find((r) => !r.nearby && !r.inactive);
  const standbyRibbon = scene.ribbons.find((r) => !r.nearby && r.inactive);
  const nearbyRibbon = scene.ribbons.find((r) => r.nearby);
  assert.ok(activeRibbon);
  assert.ok(standbyRibbon);
  assert.ok(nearbyRibbon);
  assert.equal(activeRibbon.activeArrivalAxes.length, 1);
  assert.equal(standbyRibbon.activeArrivalAxes.length, 0);

  // Active runway includes edge, caution, centerline, green threshold, red stop-end,
  // ALS lead-in + decision crossbar, sequenced rabbit strobes, REIL, and 2W/2R PAPI
  const activeLamps = scene.lamps.filter((l) => !l.nearby && !l.inactive);
  assert.ok(activeLamps.some((l) => l.role === "edge" && l.color === "white"));
  assert.ok(activeLamps.some((l) => l.role === "edge-caution" && l.color === "amber"));
  assert.ok(activeLamps.some((l) => l.role === "centerline"));
  assert.ok(activeLamps.some((l) => l.role === "threshold" && l.color === "green"));
  assert.ok(activeLamps.some((l) => l.role === "endbar" && l.color === "red"));
  assert.ok(activeLamps.some((l) => l.role === "als"));
  assert.ok(activeLamps.some((l) => l.role === "als-crossbar"));
  assert.equal(activeLamps.filter((l) => l.role === "als-rabbit").length, 6);
  assert.equal(activeLamps.filter((l) => l.role === "reil").length, 2);
  assert.equal(activeLamps.filter((l) => l.role === "papi-white").length, 2);
  assert.equal(activeLamps.filter((l) => l.role === "papi-red").length, 2);
  assert.equal(scene.hasAnimatedStrobes, true);

  // Standby runway stays dimmed without ALS/PAPI/strobes
  const standbyLamps = scene.lamps.filter((l) => !l.nearby && l.inactive);
  assert.ok(standbyLamps.length > 0);
  assert.equal(standbyLamps.some((l) => l.role === "als-rabbit" || l.role === "reil"), false);

  // Taxiway path pre-samples green centerline lamps
  assert.equal(scene.taxiways.length, 1);
  assert.ok(scene.taxiways[0].centerlineLamps.length >= 10);
});

test("resolveRunwayLodWeights smoothly hands off from far ribbons to detail bulbs and taxiways", () => {
  const farGap = runwayEdgeGapPx(60, 37.6, 10);
  const midGap = runwayEdgeGapPx(60, 37.6, 12.5);
  const closeGap = runwayEdgeGapPx(60, 37.6, 14.5);

  const farLod = resolveRunwayLodWeights(farGap, 10);
  const midLod = resolveRunwayLodWeights(midGap, 12.5);
  const closeLod = resolveRunwayLodWeights(closeGap, 14.5);

  // Ribbon smoothly recedes as individual bulbs resolve
  assert.ok(farLod.ribbonAlpha > midLod.ribbonAlpha);
  assert.ok(midLod.ribbonAlpha > closeLod.ribbonAlpha);
  assert.ok(closeLod.ribbonAlpha >= 0.1 && closeLod.ribbonAlpha <= 0.2);

  // Taxiways stay off at wide zoom and smoothly reach full opacity at detail zoom
  assert.equal(farLod.taxiwayAlpha, 0);
  assert.equal(closeLod.taxiwayAlpha, 1);

  // Strobe envelope peaks right at its target phase and decays cleanly
  const peak = strobeFlashEnvelope(0.225, 0.2);
  const idle = strobeFlashEnvelope(0.7, 0.2);
  assert.ok(peak > 0.9);
  assert.ok(idle < 0.1);
});
