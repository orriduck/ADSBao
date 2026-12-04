import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import {
  AIRCRAFT_DEFAULT_EXTENT_M,
  isKnownAircraftIconName,
  resolveAircraftExtentM,
  resolveAircraftIcon,
} from "./aircraftIcon";
import { AIRCRAFT_ICON_EXTENT_M } from "./aircraftIconExtents";

const AIRCRAFT_ICON_BASE_PATH = "/icons/aircraft";

const expectIcon = (aircraft, expectedName, expectedSource) => {
  const result = resolveAircraftIcon(aircraft);
  assert.ok(result, `expected icon for ${JSON.stringify(aircraft)}, got null`);
  assert.equal(
    result.name,
    expectedName,
    `wrong icon name for ${JSON.stringify(aircraft)}`,
  );
  assert.equal(
    result.src,
    `${AIRCRAFT_ICON_BASE_PATH}/${expectedName}.svg`,
    `wrong icon src for ${JSON.stringify(aircraft)}`,
  );
  assert.equal(result.source, expectedSource);
  assert.ok(
    isKnownAircraftIconName(result.name),
    `${result.name} not in canonical icon list`,
  );
};

// Direct ICAO matches — the type designator is its own icon name.
expectIcon({ type: "A320" }, "a320", "type");
expectIcon({ type: "A321" }, "a321", "type");
expectIcon({ type: "A20N" }, "a20n", "type");
expectIcon({ type: "A21N" }, "a21n", "type");
expectIcon({ type: "A19N" }, "a19n", "type");
expectIcon({ type: "B738" }, "b738", "type");
expectIcon({ type: "B739" }, "b739", "type");
expectIcon({ type: "B748" }, "b748", "type");
expectIcon({ type: "B77W" }, "b77w", "type");
expectIcon({ type: "B77L" }, "b77l", "type");
expectIcon({ type: "B789" }, "b789", "type");
expectIcon({ type: "A359" }, "a359", "type");
expectIcon({ type: "A388" }, "a388", "type");
expectIcon({ type: "MD11" }, "md11", "type");
expectIcon({ type: "DC10" }, "dc10", "type");
expectIcon({ type: "CRJ9" }, "crj9", "type");
expectIcon({ type: "CRJ7" }, "crj7", "type");
expectIcon({ type: "DH8D" }, "dh8d", "type");
expectIcon({ type: "C172" }, "c172", "type");

// Lowercase input is normalized.
expectIcon({ type: "b738" }, "b738", "type");
expectIcon({ type: " a359 " }, "a359", "type");

// Family fallbacks for variants not in the set.
expectIcon({ type: "B73G" }, "b737", "type"); // 737 Classic variants
expectIcon({ type: "B73Q" }, "b737", "type");
expectIcon({ type: "B752" }, "b752", "type"); // direct
expectIcon({ type: "B751" }, "b753", "type"); // 757 family -> closest direct
expectIcon({ type: "B764" }, "b764", "type"); // direct
expectIcon({ type: "B767" }, "b763", "type"); // no b767 direct, family -> b763
expectIcon({ type: "A319" }, "a318", "type");
expectIcon({ type: "A322" }, "a320", "type"); // unusual A32x variant
expectIcon({ type: "A350" }, "a359", "type"); // generic A350 token
expectIcon({ type: "A380" }, "a388", "type"); // generic A380 token
expectIcon({ type: "MD83" }, "md11", "type");
expectIcon({ type: "MD90" }, "md11", "type");
expectIcon({ type: "DC9" }, "md11", "type");
expectIcon({ type: "L101" }, "md11", "type");
expectIcon({ type: "CRJX" }, "crjx", "type"); // direct
expectIcon({ type: "DH8A" }, "dh8c", "type"); // family -> closest dash 8
expectIcon({ type: "E170" }, "e170", "type"); // direct
expectIcon({ type: "E175" }, "e170", "type"); // family
expectIcon({ type: "E190" }, "e195", "type");
expectIcon({ type: "E295" }, "e195", "type");
expectIcon({ type: "ERJ" }, "e35l", "type");
expectIcon({ type: "E145" }, "e35l", "type");
expectIcon({ type: "F100" }, "f50", "type");
expectIcon({ type: "F70" }, "f50", "type");
expectIcon({ type: "F2TH" }, "fa7x", "type");
expectIcon({ type: "GLF5" }, "glf6", "type");
expectIcon({ type: "GLEX" }, "glf6", "type");
expectIcon({ type: "G650" }, "glf6", "type");
expectIcon({ type: "LJ60" }, "lj35", "type");
expectIcon({ type: "F-14" }, "f15", "type");
expectIcon({ type: "F-18" }, "f18h", "type");
expectIcon({ type: "C152" }, "c172", "type");
expectIcon({ type: "C525" }, "c25b", "type");

// Category fallback when the aircraft has no resolvable type code. Targets
// are real icons in the new set (no more a1/a2/b1 generic shapes).
expectIcon({ category: "A1" }, "c172", "category");
expectIcon({ category: "A2" }, "c25b", "category");
expectIcon({ category: "A3" }, "a320", "category");
expectIcon({ category: "A4" }, "b753", "category");
expectIcon({ category: "A5" }, "b77w", "category");
expectIcon({ category: "A6" }, "f16", "category");
expectIcon({ category: "A7" }, "h60", "category");
expectIcon({ type: "ZZZZ", category: "A3" }, "a320", "category");

// Type wins over category when both resolve.
expectIcon({ type: "A320", category: "A5" }, "a320", "type");

// Non-airplane categories (gliders / LTA / ground vehicles) -> null so the
// caller draws the arrow / dot.
assert.equal(resolveAircraftIcon({ category: "A0" }), null);
assert.equal(resolveAircraftIcon({ category: "B1" }), null);
assert.equal(resolveAircraftIcon({ category: "B4" }), null);
assert.equal(resolveAircraftIcon({ category: "C2" }), null);

// Unknown / empty -> null.
assert.equal(resolveAircraftIcon({}), null);
assert.equal(resolveAircraftIcon({ type: "" }), null);
assert.equal(resolveAircraftIcon({ type: "ZZZZ" }), null);

// Allowlist behaviour for the proxy route.
assert.equal(isKnownAircraftIconName("a320"), true);
assert.equal(isKnownAircraftIconName("b737"), true);
assert.equal(isKnownAircraftIconName("c172"), true);
assert.equal(isKnownAircraftIconName("unidentified"), true);
assert.equal(isKnownAircraftIconName("cessna"), false); // legacy name retired
assert.equal(isKnownAircraftIconName("../etc/passwd"), false);
assert.equal(isKnownAircraftIconName("a320.svg"), false);
assert.equal(isKnownAircraftIconName(""), false);
assert.equal(isKnownAircraftIconName(null), false);

// The base path is same-origin so CSS mask-image works without CORS.
assert.equal(AIRCRAFT_ICON_BASE_PATH.startsWith("/"), true);

// Sanity: the canonical list covers the major commercial ICAO types.
assert.equal(isKnownAircraftIconName("a320"), true);
assert.equal(isKnownAircraftIconName("b738"), true);
assert.equal(isKnownAircraftIconName("b77w"), true);
assert.equal(isKnownAircraftIconName("crj9"), true);
assert.equal(isKnownAircraftIconName("md11"), true);

// Real-size extents come straight from the silhouette viewBoxes (metres).
const iconDir = join(process.cwd(), "public/icons/aircraft");
const svgNames = readdirSync(iconDir)
  .filter((file) => file.endsWith(".svg"))
  .map((file) => file.replace(/\.svg$/, ""));
assert.deepEqual(Object.keys(AIRCRAFT_ICON_EXTENT_M).sort(), svgNames.sort());
for (const name of svgNames) {
  const svg = readFileSync(join(iconDir, `${name}.svg`), "utf8");
  const [, , width, height] = svg
    .match(/viewBox="([^"]+)"/)[1]
    .trim()
    .split(/\s+/)
    .map(Number);
  assert.ok(
    Math.abs(AIRCRAFT_ICON_EXTENT_M[name] - Math.max(width, height)) <= 0.051,
    `${name} extent matches its viewBox`,
  );
}

// A heavy reads larger than a narrow-body, which reads larger than a light single.
assert.equal(resolveAircraftExtentM({ type: "B744" }), AIRCRAFT_ICON_EXTENT_M.b744);
assert.equal(resolveAircraftExtentM({ type: "A320" }), AIRCRAFT_ICON_EXTENT_M.a320);
assert.equal(resolveAircraftExtentM({ type: "C172" }), AIRCRAFT_ICON_EXTENT_M.c172);
assert.ok(
  resolveAircraftExtentM({ type: "B744" }) > resolveAircraftExtentM({ type: "A320" }),
);
assert.ok(
  resolveAircraftExtentM({ type: "A320" }) > resolveAircraftExtentM({ type: "C172" }),
);
// Category-only traffic sizes like its category silhouette.
assert.equal(resolveAircraftExtentM({ category: "A5" }), AIRCRAFT_ICON_EXTENT_M.b77w);
assert.equal(resolveAircraftExtentM({ category: "A1" }), AIRCRAFT_ICON_EXTENT_M.c172);
assert.equal(resolveAircraftExtentM({}), AIRCRAFT_DEFAULT_EXTENT_M);
assert.equal(resolveAircraftExtentM({ type: "ZZZZ", category: "B1" }), AIRCRAFT_DEFAULT_EXTENT_M);

console.log("aircraftIcon.test.ts ok");
