import assert from "node:assert/strict";

import {
  buildRenderableAirportSurfaceFeatureCollection,
  buildRunwayApproachVisualization,
  buildRunwayCenterlineCollection,
  buildRunwayEndLabels,
  buildRunwayMapFromSurfaceMap,
  resolveRunwayAnnotationVisibility,
} from "@/models/airport/runwayAnnotationModel";
import {
  ZOOM_AIRPORT,
  ZOOM_APPROACH,
  ZOOM_DETAIL,
} from "@/utils/airportMapDisplay";
import { shouldShowRunwayEndLabelsForZoom } from "@/models/airport/airportMapZoomFeatures";
import { test } from "vitest";

test("runwayAnnotationModel", async () => {
  const runwayMap = {
    airport: "KBOS",
    source: "OurAirports",
    cycle: "260514",
    runways: [
      {
        id: "04R/22L",
        widthFt: 150,
        ends: [
          { ident: "04R", lat: 42.35404, lon: -71.010352 },
          { ident: "22L", lat: 42.377344, lon: -70.999076 },
        ],
        centerline: {
          type: "Feature",
          geometry: {
            type: "LineString",
            coordinates: [
              [-71.010352, 42.35404],
              [-70.999076, 42.377344],
            ],
          },
          properties: { id: "04R/22L" },
        },
      },
    ],
  };

  const metersBetween = ([leftLon, leftLat], [rightLon, rightLat]) => {
    const metersPerDegreeLatitude = 111_320;
    const metersPerDegreeLongitude =
      metersPerDegreeLatitude * Math.cos((leftLat * Math.PI) / 180);
    const dx = (rightLon - leftLon) * metersPerDegreeLongitude;
    const dy = (rightLat - leftLat) * metersPerDegreeLatitude;
    return Math.hypot(dx, dy);
  };

  assert.deepEqual(buildRunwayEndLabels(runwayMap), [
    {
      key: "04R/22L-04R",
      runwayId: "04R/22L",
      ident: "04R",
      lat: 42.35404,
      lon: -71.010352,
    },
    {
      key: "04R/22L-22L",
      runwayId: "04R/22L",
      ident: "22L",
      lat: 42.377344,
      lon: -70.999076,
    },
  ]);

  assert.equal(shouldShowRunwayEndLabelsForZoom(ZOOM_APPROACH), false);
  assert.equal(shouldShowRunwayEndLabelsForZoom(ZOOM_AIRPORT), false);
  assert.equal(shouldShowRunwayEndLabelsForZoom(ZOOM_DETAIL), true);
  assert.deepEqual(buildRunwayEndLabels(runwayMap, { zoom: ZOOM_APPROACH }), []);
  assert.deepEqual(buildRunwayEndLabels(runwayMap, { zoom: ZOOM_AIRPORT }), []);

  assert.deepEqual(buildRunwayCenterlineCollection(runwayMap), {
    type: "FeatureCollection",
    properties: {
      airport: "KBOS",
      source: "OurAirports",
      cycle: "260514",
    },
    features: [runwayMap.runways[0].centerline],
  });

  const approachVisualization = buildRunwayApproachVisualization(runwayMap, {
    zoom: ZOOM_APPROACH,
  });
  assert.equal(approachVisualization.kind, "approach-lines");
  const approachLines = approachVisualization.data;
  assert.equal(approachLines.features.length, 2);
  assert.deepEqual(
    approachLines.features.map((feature) => feature.properties.runwayEnd),
    ["04R", "22L"],
  );
  assert.deepEqual(
    approachLines.features.map((feature) => feature.geometry.type),
    ["LineString", "LineString"],
  );
  assert.equal(Math.round(approachLines.features[0].properties.beamDistanceMeters), 5150);

  const airportLine = buildRunwayApproachVisualization(runwayMap, {
    zoom: ZOOM_AIRPORT,
  }).data.features[0];
  assert.equal(Math.round(airportLine.properties.beamDistanceMeters), 2012);

  const nearbyAirportLine = buildRunwayApproachVisualization(runwayMap, {
    zoom: ZOOM_AIRPORT,
    distanceScale: 0.3,
  }).data.features[0];
  assert.equal(Math.round(nearbyAirportLine.properties.beamDistanceMeters), 604);

  const detailLine = buildRunwayApproachVisualization(runwayMap, {
    zoom: ZOOM_DETAIL,
  }).data.features[0];
  assert.equal(Math.round(detailLine.properties.beamDistanceMeters), 998);

  const lightVisualization = buildRunwayApproachVisualization(runwayMap, {
    theme: "light",
    zoom: ZOOM_AIRPORT,
  });
  assert.equal(lightVisualization.kind, "approach-lines");
  assert.equal(
    metersBetween(
      lightVisualization.data.features[0].geometry.coordinates[0],
      lightVisualization.data.features[0].geometry.coordinates[1],
    ) > 1900,
    true,
  );

  const darkVisualization = buildRunwayApproachVisualization(runwayMap, {
    theme: "dark",
    zoom: ZOOM_AIRPORT,
  });
  assert.equal(darkVisualization.kind, "approach-lines");

  const surfaceMapFixture = {
    airport: "KBOS",
    source: "OpenStreetMap",
    sourceAttribution: "OpenStreetMap contributors",
    features: {
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          geometry: {
            type: "LineString",
            coordinates: [
              [-71.005, 42.365],
              [-70.9991, 42.3773],
            ],
          },
          properties: {
            id: "osm-way-123",
            kind: "runway",
            ref: "04R/22L",
          },
        },
        {
          type: "Feature",
          geometry: {
            type: "LineString",
            coordinates: [
              [-71.009, 42.356],
              [-71.005, 42.365],
            ],
          },
          properties: {
            id: "osm-way-124",
            kind: "runway",
            ref: "4R/22L",
          },
        },
        {
          type: "Feature",
          geometry: {
            type: "LineString",
            coordinates: [
              [-71.0103, 42.354],
              [-71.009, 42.356],
            ],
          },
          properties: {
            id: "osm-way-125",
            kind: "runway",
            ref: "<nil>",
          },
        },
        {
          type: "Feature",
          geometry: {
            type: "LineString",
            coordinates: [
              [-71.01, 42.35],
              [-71.02, 42.36],
            ],
          },
          properties: {
            id: "osm-way-456",
            kind: "taxiway",
            ref: "A",
          },
        },
      ],
    },
  };
  const surfaceRunwayMap = buildRunwayMapFromSurfaceMap(
    surfaceMapFixture,
    runwayMap,
  );
  assert.equal(surfaceRunwayMap?.source, "OpenStreetMap");
  assert.equal(surfaceRunwayMap?.runways.length, 1);
  assert.equal(surfaceRunwayMap?.runways[0].id, "04R/22L");
  assert.deepEqual(
    surfaceRunwayMap?.runways[0].ends.map((end) => end.ident),
    ["04R", "22L"],
  );
  assert.deepEqual(
    buildRunwayCenterlineCollection(surfaceRunwayMap).features[0].geometry
      .coordinates,
    [
      [-71.0103, 42.354],
      [-71.009, 42.356],
      [-71.005, 42.365],
      [-70.9991, 42.3773],
    ],
  );
  const renderableSurface =
    buildRenderableAirportSurfaceFeatureCollection(surfaceMapFixture, runwayMap);
  assert.deepEqual(
    renderableSurface?.features.map((feature) => feature.properties.id),
    ["osm-way-456", "osm-runway-04R-22L"],
  );

  assert.deepEqual(
    resolveRunwayAnnotationVisibility({
      showRunwayBeams: true,
    }),
    { showBeams: true, showBadges: true },
  );
  assert.deepEqual(
    resolveRunwayAnnotationVisibility({
      showRunwayBeams: false,
    }),
    { showBeams: false, showBadges: true },
  );
});
