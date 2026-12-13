import assert from "node:assert/strict";

import {
  filterAirspacesForLevel,
  resolveAirspaceChartCategory,
  resolveAirspaceClassLetter,
  resolveAirspaceTypeCode,
  terminalNameKey,
} from "@/models/airport/airspaceChartModel";
import { test } from "vitest";

test("airspaceChartModel", async () => {
  const square = (lon: number, lat: number, half: number) => ({
    type: "Polygon",
    coordinates: [[
      [lon - half, lat - half],
      [lon + half, lat - half],
      [lon + half, lat + half],
      [lon - half, lat + half],
      [lon - half, lat - half],
    ]],
  });

  const ring = (lon: number, lat: number, inner: number, outer: number) => ({
    type: "Polygon",
    coordinates: [
      square(lon, lat, outer).coordinates[0],
      square(lon, lat, inner).coordinates[0],
    ],
  });

  // Anchor airport at 0,0. One degree of latitude is 60 NM.
  const anchor = { lat: 0, lon: 0 };

  const airspace = (id: string, fields: Record<string, any>) => ({
    id,
    name: id,
    geometry: square(0, 0, 0.1),
    ...fields,
  });

  {
    // OpenAIP codes win; labels are the fallback.
    assert.equal(resolveAirspaceTypeCode({ type: "4", typeLabel: "CTR" }), 4);
    assert.equal(resolveAirspaceTypeCode({ typeLabel: "Restricted Area" }), 1);
    assert.equal(resolveAirspaceTypeCode({}), -1);
    assert.equal(resolveAirspaceClassLetter({ icaoClass: 1 }), "B");
    assert.equal(resolveAirspaceClassLetter({ icaoClass: 8, classLabel: "Unclassified / SUA" }), "");
    assert.equal(resolveAirspaceClassLetter({ classLabel: "d" }), "D");
  }

  {
    // Sectional colour categories.
    assert.equal(resolveAirspaceChartCategory({ type: "4", icaoClass: 1 }), "class-b");
    assert.equal(resolveAirspaceChartCategory({ type: "7", icaoClass: 2 }), "class-c");
    assert.equal(resolveAirspaceChartCategory({ type: "4", icaoClass: 3 }), "class-d");
    assert.equal(resolveAirspaceChartCategory({ type: "1", icaoClass: 8 }), "special-use");
    assert.equal(resolveAirspaceChartCategory({ type: "2", icaoClass: 8 }), "special-use");
    assert.equal(resolveAirspaceChartCategory({ type: "3", icaoClass: 8 }), "special-use");
    assert.equal(resolveAirspaceChartCategory({ type: "8", icaoClass: 8 }), "special-use");
    assert.equal(resolveAirspaceChartCategory({ type: "7", icaoClass: 0 }), "other");
    assert.equal(resolveAirspaceChartCategory({ type: "26", icaoClass: 4 }), "other");
    assert.equal(resolveAirspaceChartCategory({ type: "10", icaoClass: 8 }), "other");
    assert.equal(resolveAirspaceChartCategory(null), "other");
  }

  {
    assert.equal(terminalNameKey("NEW YORK CLASS B"), "NEW YORK");
    assert.equal(terminalNameKey("LONDON TMA 3"), "LONDON");
    assert.equal(terminalNameKey("CTR FRANKFURT"), "FRANKFURT");
    assert.equal(terminalNameKey("LONG ISLAND MACARTHUR AIRPORT CLASS C"), "LONG ISLAND MACARTHUR AIRPORT");
    assert.equal(terminalNameKey("CTR"), "");
  }

  {
    const airspaces = [
      airspace("BOSTON CLASS B", { type: "4", icaoClass: 1 }),
      airspace("BOSTON CLASS B shelf", {
        name: "BOSTON CLASS B",
        type: "4",
        icaoClass: 1,
        geometry: ring(0, 0, 0.12, 0.3),
      }),
      airspace("NORWOOD CLASS D", { type: "4", icaoClass: 3, geometry: square(0.2, 0, 0.05) }),
      airspace("LONDON TMA 1", { type: "7", icaoClass: 0, geometry: square(0, 0, 0.6) }),
      airspace("LONDON TMA 3", { type: "7", icaoClass: 0, geometry: square(0.8, 0, 0.1) }),
      airspace("BOSTON CLASS E5", { type: "26", icaoClass: 4, geometry: square(0, 0, 1) }),
      airspace("RMZ", { type: "6", icaoClass: 6 }),
      airspace("BOSTON FIR", { type: "10", icaoClass: 8, geometry: square(0, 0, 5) }),
      airspace("R-NEAR", { type: "1", icaoClass: 8, geometry: square(0.5, 0, 0.05) }),
      airspace("P-NEAR", { type: "3", icaoClass: 8, geometry: square(0, 0.4, 0.05) }),
      airspace("D-FAR", { type: "2", icaoClass: 8, geometry: square(2, 0, 0.05) }),
      airspace("TRA", { type: "8", icaoClass: 8, geometry: square(-0.5, 0, 0.05) }),
      airspace("WARNING", { type: "18", icaoClass: 8, geometry: square(0.1, 0.1, 0.01) }),
      airspace("GLIDING", { type: "28", icaoClass: 8 }),
    ];
    const ids = (level: string, options = {}) =>
      filterAirspacesForLevel(airspaces, level, options).map((item) => item.id);

    assert.deepEqual(ids("off", { anchor }), []);
    assert.equal(ids("all", { anchor }).length, airspaces.length);

    // Own terminal pieces (by containment or shared name), special use within
    // 80 NM. Another airport's Class D, Class E/G, FIR and the rest are hidden.
    assert.deepEqual(ids("airport", { anchor }), [
      "BOSTON CLASS B",
      "BOSTON CLASS B shelf",
      "LONDON TMA 1",
      "LONDON TMA 3",
      "R-NEAR",
      "P-NEAR",
      "TRA",
    ]);
    assert.deepEqual(
      ids("airport", { anchor, radiusNm: 20 }).filter((id) => /NEAR|FAR|TRA/.test(id)),
      [],
    );
    assert.deepEqual(ids("airport", { anchor, radiusNm: 200 }).includes("D-FAR"), true);

    // Without an airport the level keeps every Class A-D terminal and
    // special-use area.
    assert.deepEqual(ids("airport"), [
      "BOSTON CLASS B",
      "BOSTON CLASS B shelf",
      "NORWOOD CLASS D",
      "LONDON TMA 1",
      "LONDON TMA 3",
      "R-NEAR",
      "P-NEAR",
      "D-FAR",
      "TRA",
    ]);

    // Unknown levels fall back to the default.
    assert.deepEqual(ids("bogus", { anchor }), ids("airport", { anchor }));
  }

  console.log("airspaceChartModel.test.ts ok");
});
