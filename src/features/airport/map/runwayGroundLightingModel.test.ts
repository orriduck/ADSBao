import assert from "node:assert/strict";

import { AIRPORT_MAP_ZOOM, AIRPORT_MAP_ZOOM_MAX } from "../../../config/aviation";
import {
  buildRunwayGroundLightingCollection,
  runwayEdgeGapPx,
  runwayLightLineStyle,
} from "./runwayGroundLightingModel";

// A ~3 km straight runway near KBOS, north–south, ~60 m wide.
const runway = (overrides: Record<string, any> = {}) => ({
  id: "15R/33L",
  widthFt: 197, // ~60 m
  lighted: true,
  ends: [
    { ident: "15R", lat: 42.36, lon: -71.01 },
    { ident: "33L", lat: 42.387, lon: -71.01 },
  ],
  centerline: {
    type: "Feature",
    geometry: {
      type: "LineString",
      coordinates: [
        [-71.01, 42.36],
        [-71.01, 42.387],
      ],
    },
  },
  ...overrides,
});

const rolesOf = (fc: Record<string, any>) =>
  fc.features.map((f: Record<string, any>) => f.properties.role);

// Empty / missing input → empty collection.
assert.deepEqual(buildRunwayGroundLightingCollection(null).features, []);
assert.deepEqual(buildRunwayGroundLightingCollection({ runways: [] }).features, []);

// Unlighted runways are skipped.
assert.deepEqual(
  buildRunwayGroundLightingCollection({ runways: [runway({ lighted: false })] }).features,
  [],
);

const fc = buildRunwayGroundLightingCollection({ runways: [runway()] });
const roles = rolesOf(fc);

// Two edges × (amber, white, amber) = 4 amber caution + 2 white edge segments.
assert.equal(roles.filter((r: string) => r === "edge-caution").length, 4);
assert.equal(roles.filter((r: string) => r === "edge").length, 2);

// One centerline, two end bars, four REIL points per runway.
assert.equal(roles.filter((r: string) => r === "centerline").length, 1);
assert.equal(roles.filter((r: string) => r === "endbar").length, 2);
assert.equal(roles.filter((r: string) => r === "reil").length, 4);

// Every feature has a finite LineString/Point geometry.
for (const f of fc.features) {
  assert.ok(["LineString", "Point"].includes(f.geometry.type));
}

// The two edges sit on opposite sides of the -71.01 centerline.
const edges = fc.features.filter((f: Record<string, any>) => f.properties.role === "edge");
const edgeLons = edges.map((e: Record<string, any>) => e.geometry.coordinates[0][0]);
assert.ok(Math.min(...edgeLons) < -71.01, "one edge west of centerline");
assert.ok(Math.max(...edgeLons) > -71.01, "one edge east of centerline");

// The white middle stays dominant (> ~60% of the ~0.027° runway extent).
const whiteEdge = edges[0];
const [wa, wb] = whiteEdge.geometry.coordinates;
assert.ok(
  Math.abs(wb[1] - wa[1]) > 0.013,
  "white middle dominates the amber caution zones",
);

// Light sizes follow the runway's on-screen width. At the first lit zoom a
// 45 m runway is ~4.5 px wide; a fixed 6.2 px halo merged both edges into one
// row of blobs there.
const kbosRunway = buildRunwayGroundLightingCollection({
  runways: [runway({ widthFt: 150 })],
}).features.find((f: Record<string, any>) => f.properties.role === "edge");
const gapAtFirstLitZoom = runwayEdgeGapPx(kbosRunway.properties, AIRPORT_MAP_ZOOM.detail);
assert.ok(gapAtFirstLitZoom > 4 && gapAtFirstLitZoom < 5, `edge gap ${gapAtFirstLitZoom}`);
for (const role of ["edge", "edge-caution", "centerline"]) {
  const halo = runwayLightLineStyle(role, gapAtFirstLitZoom, "halo");
  const core = runwayLightLineStyle(role, gapAtFirstLitZoom, "core");
  assert.ok(halo.weight < gapAtFirstLitZoom, `${role} halo stays inside the edge gap`);
  assert.ok(core.weight >= 0.7 && core.weight <= halo.weight, `${role} core stays visible`);
}

// Sizes grow without a jump and settle at the full-detail style when zoomed in.
let previous = 0;
for (let zoom = AIRPORT_MAP_ZOOM.detail; zoom <= AIRPORT_MAP_ZOOM_MAX; zoom += 0.25) {
  const { weight } = runwayLightLineStyle("edge", runwayEdgeGapPx(kbosRunway.properties, zoom), "halo");
  assert.ok(weight >= previous, `halo weight never shrinks while zooming in (z${zoom})`);
  previous = weight;
}
const fullDetailGap = runwayEdgeGapPx(kbosRunway.properties, AIRPORT_MAP_ZOOM_MAX);
assert.deepEqual(
  {
    core: runwayLightLineStyle("edge", fullDetailGap, "core").weight,
    halo: runwayLightLineStyle("edge", fullDetailGap, "halo").weight,
    dash: runwayLightLineStyle("edge", fullDetailGap, "core").dashArray,
  },
  { core: 2, halo: 6.2, dash: "1 7" },
);

// On 2x/3x phones the halo keeps the same device-pixel fringe as on a 1x
// screen. Sized in CSS pixels it became a hard-edged disk around every light
// and the disks touched into a bead chain.
for (const gap of [gapAtFirstLitZoom, fullDetailGap]) {
  for (const role of ["edge", "edge-caution", "centerline", "endbar"]) {
    const fringeDevicePx = (dpr: number) => {
      const halo = runwayLightLineStyle(role, gap, "halo", dpr).weight;
      const core = runwayLightLineStyle(role, gap, "core", dpr).weight;
      return ((halo - core) / 2) * dpr;
    };
    for (const dpr of [2, 3]) {
      assert.ok(
        fringeDevicePx(dpr) <= fringeDevicePx(1) + 0.05,
        `${role} halo fringe at ${dpr}x (${fringeDevicePx(dpr)}) <= 1x (${fringeDevicePx(1)})`,
      );
      assert.ok(fringeDevicePx(dpr) > 0, `${role} keeps a halo at ${dpr}x`);
    }
  }
}
assert.equal(runwayLightLineStyle("edge", fullDetailGap, "halo", 3).weight, 3.4);
assert.equal(runwayLightLineStyle("edge", fullDetailGap, "core", 3).weight, 2);

console.log("runwayGroundLightingModel: all assertions passed");
