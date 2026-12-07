import assert from "node:assert/strict";
import { test } from "node:test";
import {
  advanceHighwayParticle,
  buildHighwayPolyline,
  extractHighwayPolylinesFromFeatures,
  isHighwayMotorwayLayer,
  samplePolylinePose,
  spawnHighwayParticles,
} from "@/models/airport/nightHighwayTrafficModel";

test("isHighwayMotorwayLayer matches only visible motorway/trunk line decks", () => {
  assert.equal(
    isHighwayMotorwayLayer({ id: "road_motorway", type: "line", "source-layer": "transportation" }),
    true,
  );
  assert.equal(
    isHighwayMotorwayLayer({ id: "road_trunk", type: "line", "source-layer": "transportation" }),
    true,
  );
  assert.equal(
    isHighwayMotorwayLayer({ id: "road_motorway_casing", type: "line", "source-layer": "transportation" }),
    false,
  );
  assert.equal(
    isHighwayMotorwayLayer({ id: "tunnel_motorway", type: "line", "source-layer": "transportation" }),
    false,
  );
  assert.equal(
    isHighwayMotorwayLayer({ id: "road_residential", type: "line", "source-layer": "transportation" }),
    false,
  );
});

test("extracts motorway polylines and moves particles smoothly along curves", () => {
  const features = [
    {
      properties: { class: "motorway" },
      geometry: {
        type: "LineString",
        coordinates: [
          [0, 0],
          [1, 0],
          [2, 0],
        ],
      },
    },
    {
      properties: { class: "motorway", brunnel: "tunnel" },
      geometry: {
        type: "LineString",
        coordinates: [
          [0, 1],
          [2, 1],
        ],
      },
    },
  ];

  const polylines = extractHighwayPolylinesFromFeatures(features, ([lng, lat]) => ({
    x: lng * 100,
    y: lat * 100,
  }));
  assert.equal(polylines.length, 1);
  assert.equal(polylines[0].totalLen, 200);

  const particles = spawnHighwayParticles(polylines, 11, () => 0.4);
  assert.ok(particles.length >= 10);

  const p = particles[0];
  const before = p.distancePx;
  advanceHighwayParticle(p, polylines[0].totalLen, 1.0);
  assert.notEqual(p.distancePx, before);

  const pose = samplePolylinePose(polylines[0], 100);
  assert.equal(Math.round(pose.x), 100);
  assert.equal(Math.round(pose.y), 0);
  assert.equal(Math.round(pose.dx), 1);
  assert.equal(Math.round(pose.dy), 0);
  assert.equal(pose.edgeFade, 1);
});

test("buildHighwayPolyline ignores tiny road fragments", () => {
  assert.equal(
    buildHighwayPolyline([
      { x: 0, y: 0 },
      { x: 5, y: 5 },
    ]),
    null,
  );
});
