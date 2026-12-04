import assert from "node:assert/strict";
import test from "node:test";

import {
  aircraftMatchesFilters,
  aircraftTypeLabel,
  getNextAirborneFilter,
  getAircraftTypeGroups,
  getNextEntityFilter,
  isAltitudeSelectionAll,
  normalizeAltitudeLevelSelection,
  summarizeAltitudeSelection,
} from "./aircraftFilters";

test("cycles airborne filter from all to airborne to ground and back", () => {
  assert.equal(getNextAirborneFilter("all"), "airborne");
  assert.equal(getNextAirborneFilter("airborne"), "ground");
  assert.equal(getNextAirborneFilter("ground"), "all");
  assert.equal(getNextAirborneFilter("stale"), "all");
});

test("filters aircraft by airborne state without route metadata", () => {
  assert.equal(
    aircraftMatchesFilters({ onGround: false }, { airborneFilter: "airborne" }),
    true,
  );
  assert.equal(
    aircraftMatchesFilters({ onGround: true }, { airborneFilter: "airborne" }),
    false,
  );
  assert.equal(
    aircraftMatchesFilters({ onGround: true }, { airborneFilter: "ground" }),
    true,
  );
  assert.equal(
    aircraftMatchesFilters({ onGround: false }, { airborneFilter: "ground" }),
    false,
  );
});

test("cycles entity filter from all to aircraft to airports and back", () => {
  assert.equal(getNextEntityFilter("all"), "aircraft");
  assert.equal(getNextEntityFilter("aircraft"), "airports");
  assert.equal(getNextEntityFilter("airports"), "all");
});

test("falls back to all after an unknown entity filter value", () => {
  assert.equal(getNextEntityFilter("stale"), "all");
});

test("filters aircraft by airport movement", () => {
  const departure = { movement: "DEPARTURE", flightRouteLabel: "BOS-LAX" };
  const arrival = { movement: "ARRIVAL", flightRouteLabel: "LAX-BOS" };
  const unknown = { movement: "UNKNOWN", flightRouteLabel: "ORD-DFW" };

  assert.equal(
    aircraftMatchesFilters(departure, { movementFilter: "departures" }),
    true,
  );
  assert.equal(
    aircraftMatchesFilters(arrival, { movementFilter: "departures" }),
    false,
  );
  assert.equal(
    aircraftMatchesFilters(arrival, { movementFilter: "arrivals" }),
    true,
  );
  assert.equal(
    aircraftMatchesFilters(unknown, { movementFilter: "arrivals" }),
    false,
  );
  assert.equal(
    aircraftMatchesFilters(unknown, { movementFilter: "all" }),
    true,
  );
});

test("defaults altitude filters to aircraft below 10,000 ft", () => {
  assert.equal(aircraftMatchesFilters({ altitude: 2500 }), true);
  assert.equal(aircraftMatchesFilters({ altitude: 9999 }), true);
  assert.equal(aircraftMatchesFilters({ altitude: 10000 }), false);
  assert.equal(aircraftMatchesFilters({ altitude: 20000 }), false);
});

test("matches multi-selected altitude bands by boundary", () => {
  assert.equal(
    aircraftMatchesFilters(
      { altitude: 2999 },
      { altitudeLevel: ["below-3000"] },
    ),
    true,
  );
  assert.equal(
    aircraftMatchesFilters(
      { altitude: 3000 },
      { altitudeLevel: ["3000-10000"] },
    ),
    true,
  );
  assert.equal(
    aircraftMatchesFilters(
      { altitude: 10000 },
      { altitudeLevel: ["10000-20000"] },
    ),
    true,
  );
  assert.equal(
    aircraftMatchesFilters(
      { altitude: 20000 },
      { altitudeLevel: ["above-20000"] },
    ),
    true,
  );
});

test("keeps unknown altitude aircraft in the low altitude band", () => {
  assert.equal(
    aircraftMatchesFilters({}, { altitudeLevel: ["below-3000"] }),
    true,
  );
  assert.equal(
    aircraftMatchesFilters({}, { altitudeLevel: ["3000-10000"] }),
    false,
  );
});

test("normalizes altitude multi-select and all selection", () => {
  assert.deepEqual(normalizeAltitudeLevelSelection("all"), [
    "below-3000",
    "3000-10000",
    "10000-20000",
    "above-20000",
  ]);
  assert.deepEqual(normalizeAltitudeLevelSelection(["below-3000", "below-3000"]), [
    "below-3000",
  ]);
  assert.equal(isAltitudeSelectionAll(["below-3000", "3000-10000"]), false);
  assert.equal(
    isAltitudeSelectionAll([
      "below-3000",
      "3000-10000",
      "10000-20000",
      "above-20000",
    ]),
    true,
  );
});

test("groups aircraft type filters by raw ICAO value while displaying friendly names", () => {
  const groups = getAircraftTypeGroups([
    { type: " b38m ", category: " a3 " },
    {
      type: " e75l ",
      category: " a3 ",
      desc: "EMBRAER ERJ-170-200 (long wing)",
    },
  ]);

  assert.deepEqual(
    groups.find((group) => group.category === "A3")?.types,
    [
      {
        value: "B38M",
        label: "Boeing 737 MAX 8",
        shortLabel: "737 MAX 8",
        icaoType: "B38M",
      },
      {
        value: "E75L",
        label: "Embraer 175",
        shortLabel: "E175",
        icaoType: "E75L",
      },
    ],
  );
});

test("keeps aircraft type filter values as ICAO codes", () => {
  assert.equal(
    aircraftTypeLabel({
      type: " e75l ",
      category: " a3 ",
      desc: "EMBRAER ERJ-170-200 (long wing)",
    }),
    "E75L",
  );
});

test("labels category-only aircraft as unclassified in type filters", () => {
  const groups = getAircraftTypeGroups([{ category: " a3 " }]);

  assert.deepEqual(
    groups.find((group) => group.category === "A3")?.types,
    [
      {
        value: "A3",
        label: "All Unclassified",
        shortLabel: "All Unclassified",
        icaoType: "",
      },
    ],
  );
});

test("summarizes altitude selections as one short reading", () => {
  assert.deepEqual(summarizeAltitudeSelection(["below-3000", "3000-10000"]), {
    kind: "below",
    ft: 10000,
  });
  assert.deepEqual(summarizeAltitudeSelection(["above-20000", "10000-20000"]), {
    kind: "above",
    ft: 10000,
  });
  assert.deepEqual(summarizeAltitudeSelection(["3000-10000", "10000-20000"]), {
    kind: "range",
    fromFt: 3000,
    toFt: 20000,
  });
  assert.deepEqual(summarizeAltitudeSelection(["below-3000", "above-20000"]), {
    kind: "bands",
    count: 2,
  });
  assert.deepEqual(summarizeAltitudeSelection(["10000-20000"]), {
    kind: "option",
    value: "10000-20000",
  });
  assert.deepEqual(summarizeAltitudeSelection("all"), { kind: "all" });
});
