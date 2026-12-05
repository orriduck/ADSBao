import assert from "node:assert/strict";

import {
  buildAirspaceOverlayAnimationPlan,
  buildAirspaceOverlayFeatures,
  airspaceIdsToRestyle,
  resolveAirspaceEdgeOpacity,
  resolveAirspaceHatchOpacity,
  resolveAirspaceInitialOpacity,
  resolveAirspaceInteriorPattern,
  resolveAirspaceOverlayFocusStyle,
  resolveAirspaceOverlayStyle,
  resolveAirspaceSelectionStyle,
} from "./airspaceOverlayModel";

const polygon = {
  type: "Polygon",
  coordinates: [
    [
      [100.7, 13.6],
      [100.9, 13.6],
      [100.9, 13.8],
      [100.7, 13.6],
    ],
  ],
};

{
  const features = buildAirspaceOverlayFeatures([
    {
      id: "danger-1",
      name: "VTD20 HUA HIN",
      typeLabel: "Danger Area",
      classLabel: "B",
      lowerLimitLabel: "SFC",
      upperLimitLabel: "11000 ft MSL",
      accessTag: { level: "caution", shortLabel: "Caution" },
      geometry: polygon,
    },
    {
      id: "missing-geometry",
      name: "No Geometry",
      accessTag: { level: "controlled", shortLabel: "Controlled" },
    },
  ]);

  assert.equal(features.length, 1);
  assert.equal(features[0].type, "Feature");
  assert.equal(features[0].properties.name, "VTD20 HUA HIN");
  assert.equal(features[0].properties.classLabel, "B");
  assert.equal(features[0].properties.accessLevel, "caution");
  assert.equal(features[0].properties.chartCategory, "special-use");
  assert.equal(features[0].properties.upperLimitLabel, "11000 ft MSL");
  assert.equal(features[0].properties.verticalLimit, "SFC - 11000 ft MSL");
}

{
  const largePolygon = {
    type: "Polygon",
    coordinates: [[
      [100, 13],
      [103, 13],
      [103, 16],
      [100, 13],
    ]],
  };
  const smallPolygon = {
    type: "Polygon",
    coordinates: [[
      [100.7, 13.6],
      [100.8, 13.6],
      [100.8, 13.7],
      [100.7, 13.6],
    ]],
  };
  const orderedFeatures = buildAirspaceOverlayFeatures([
    {
      id: "small",
      name: "Small Top Airspace",
      accessTag: { level: "controlled", shortLabel: "Controlled" },
      geometry: smallPolygon,
    },
    {
      id: "large",
      name: "Large Base Airspace",
      accessTag: { level: "controlled", shortLabel: "Controlled" },
      geometry: largePolygon,
    },
  ]);

  assert.equal(orderedFeatures[0].properties.id, "large");
  assert.equal(orderedFeatures[1].properties.id, "small");
}

{
  const enterPlan = buildAirspaceOverlayAnimationPlan([{}, {}, {}], "enter");
  assert.deepEqual(
    enterPlan.steps.map((step) => [step.index, step.delayMs]),
    [
      [0, 0],
      [1, 32],
      [2, 64],
    ],
  );
  assert.equal(enterPlan.itemDurationMs, 220);

  const exitPlan = buildAirspaceOverlayAnimationPlan([{}, {}, {}], "exit");
  assert.deepEqual(
    exitPlan.steps.map((step) => [step.index, step.delayMs]),
    [
      [2, 0],
      [1, 32],
      [0, 64],
    ],
  );

  const densePlan = buildAirspaceOverlayAnimationPlan(Array.from({ length: 80 }), "enter");
  assert.equal(Math.max(...densePlan.steps.map((step) => step.delayMs)), 420);
  assert.equal(densePlan.totalDurationMs, 640);

  const reducedPlan = buildAirspaceOverlayAnimationPlan([{}, {}], "enter", {
    reducedMotion: true,
  });
  assert.equal(reducedPlan.itemDurationMs, 0);
  assert.equal(reducedPlan.totalDurationMs, 0);
  assert.deepEqual(reducedPlan.steps.map((step) => step.delayMs), [0, 0]);
}

{
  assert.equal(
    resolveAirspaceInitialOpacity({ visible: true, animateInitialEnter: true }),
    0,
  );
  assert.equal(
    resolveAirspaceInitialOpacity({ visible: true, animateInitialEnter: false }),
    1,
  );
  assert.equal(
    resolveAirspaceInitialOpacity({ visible: false, animateInitialEnter: true }),
    0,
  );
}

{
  const style = (chartCategory: string) =>
    resolveAirspaceOverlayStyle({ properties: { chartCategory } });

  const classB = style("class-b");
  assert.equal(classB.color, "var(--airspace-class-b-stroke)");
  assert.equal(classB.fillColor, "var(--airspace-class-b-fill)");
  assert.equal(classB.dashArray, undefined);
  assert.equal(classB.fillOpacity, 0);
  assert.equal(classB.opacity, 0.44);

  assert.equal(style("class-c").color, "var(--airspace-class-c-stroke)");
  assert.equal(style("class-c").dashArray, undefined);
  assert.equal(style("class-d").color, "var(--airspace-class-d-stroke)");
  assert.equal(style("class-d").dashArray, "7 5");
  assert.equal(style("special-use").color, "var(--airspace-special-use-stroke)");
  assert.equal(style("special-use").dashArray, "3 4");
  assert.equal(style("other").color, "var(--airspace-other-stroke)");
  assert.equal(style("other").dashArray, "1 6");
  assert.equal(style("unexpected").color, "var(--airspace-other-stroke)");

  const focusedClassD = resolveAirspaceOverlayFocusStyle({
    properties: { chartCategory: "class-d" },
  });
  assert.equal(focusedClassD.fillColor, "var(--airspace-class-d-fill)");
  assert.equal(focusedClassD.fillOpacity, 0.5);
  assert.equal(focusedClassD.opacity, 0.5);
  assert.equal(focusedClassD.weight, Number(style("class-d").weight) + 0.8);
}

{
  const feature = { properties: { id: "a", accessLevel: "controlled" } };
  const other = { properties: { id: "b", accessLevel: "controlled" } };
  assert.equal(resolveAirspaceSelectionStyle(feature, "a").fillOpacity, 0.5);
  assert.equal(resolveAirspaceSelectionStyle(other, "a").fillOpacity, 0);
  assert.equal(resolveAirspaceSelectionStyle(feature, "").fillOpacity, 0);
  assert.equal(resolveAirspaceSelectionStyle({ properties: {} }, "").fillOpacity, 0);

  assert.deepEqual(airspaceIdsToRestyle("a", "b"), ["a", "b"]);
  assert.deepEqual(airspaceIdsToRestyle("", "b"), ["b"]);
  assert.deepEqual(airspaceIdsToRestyle("a", ""), ["a"]);
  assert.deepEqual(airspaceIdsToRestyle("a", "a"), []);

  assert.equal(resolveAirspaceEdgeOpacity(false), 0.23);
  assert.equal(resolveAirspaceEdgeOpacity(true), 0.39);
  assert.equal(resolveAirspaceHatchOpacity(0.7, false), 0);
  assert.equal(resolveAirspaceHatchOpacity(0.7, true), 0.35);
}

{
  assert.deepEqual(
    resolveAirspaceInteriorPattern({ properties: { chartCategory: "special-use" } }),
    {
      enabled: true,
      color: "var(--airspace-special-use-stroke)",
      opacity: 0.64,
    },
  );
  assert.equal(
    resolveAirspaceInteriorPattern({ properties: { chartCategory: "class-b" } }).enabled,
    false,
  );
}

console.log("airspaceOverlayModel.test.ts ok");
