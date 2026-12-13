import assert from "node:assert/strict";

import {
  MOBILE_SECONDARY_SHEET_DEFAULT_SNAP,
  MOBILE_SECONDARY_SHEET_EXPANDED_SNAP,
  MOBILE_SECONDARY_SHEET_SNAP_POINTS,
  resolveMobilePrimaryPillSummary,
  resolveMobileSecondarySheetViewportMetrics,
  resolveMobileSheetSelectionTransition,
  resolveNearMePillMotion,
  unwrapHeadingRotation,
} from "@/models/airport/mobileSecondaryViewModel";
import { test } from "vitest";

test("mobileSecondaryViewModel", async () => {
  assert.deepEqual(MOBILE_SECONDARY_SHEET_SNAP_POINTS, [0.48, 0.82]);

  {
    const sfo = resolveMobilePrimaryPillSummary({
      mode: "airport",
      icao: "KSFO",
      iata: "SFO",
      name: "San Francisco International Airport",
      city: "San Francisco",
      locale: "en",
      aircraftCount: 200,
    });
    assert.deepEqual(sfo, {
      mode: "airport",
      code: "SFO",
      subtitle: "San Francisco",
      count: 200,
      trailingMetric: "",
    });
  }

  {
    const generalAviation = resolveMobilePrimaryPillSummary({
      mode: "airport",
      icao: "KSQL",
      iata: "",
      name: "San Carlos Airport",
      city: "",
      locale: "en",
      aircraftCount: 14,
    });
    assert.equal(generalAviation.code, "KSQL");
    assert.equal(generalAviation.subtitle, "San Carlos Airport");
    assert.equal(generalAviation.count, 14);
  }

  {
    const nearMe = resolveMobilePrimaryPillSummary({
      mode: "nearMe",
      nearMeBadge: "Boston",
      nearMeTitle: "Massachusetts",
      aircraftCount: 38,
    });
    assert.deepEqual(nearMe, {
      mode: "nearMe",
      code: "Boston",
      subtitle: "Massachusetts",
      count: 38,
      trailingMetric: "",
    });
  }

  {
    const flight = resolveMobilePrimaryPillSummary({
      mode: "flight",
      callsign: "swa4721",
      routeLabel: "SEA → OAK",
      typeLabel: "B737",
      altitudeLabel: "8,025 ft",
    });
    assert.deepEqual(flight, {
      mode: "flight",
      code: "SWA4721",
      subtitle: "SEA → OAK",
      count: null,
      trailingMetric: "8,025 ft",
    });
  }

  {
    const resting = resolveMobileSecondarySheetViewportMetrics({
      innerHeight: 844,
      visualViewportHeight: 844,
      activeSnapPoint: MOBILE_SECONDARY_SHEET_DEFAULT_SNAP,
    });
    assert.equal(resting.keyboardOpen, false);
    assert.equal(resting.keyboardInsetPx, 0);
    assert.equal(resting.effectiveSnapPoint, 0.48);
    assert.equal(resting.visibleSheetHeightPx, 405);
  }

  {
    const keyboardActive = resolveMobileSecondarySheetViewportMetrics({
      innerHeight: 844,
      visualViewportHeight: 508,
      visualViewportOffsetTop: 0,
      activeSnapPoint: MOBILE_SECONDARY_SHEET_DEFAULT_SNAP,
    });
    assert.equal(keyboardActive.keyboardOpen, true);
    assert.equal(keyboardActive.keyboardInsetPx, 336);
    assert.equal(
      keyboardActive.effectiveSnapPoint,
      MOBILE_SECONDARY_SHEET_EXPANDED_SNAP,
    );
    assert.equal(keyboardActive.visibleSheetHeightPx, 356);
  }

  {
    assert.deepEqual(resolveMobileSheetSelectionTransition("aircraft", "a8b2c3"), {
      kind: "aircraft",
      id: "a8b2c3",
      closeSheet: true,
    });
    assert.deepEqual(resolveMobileSheetSelectionTransition("airport", "koak"), {
      kind: "airport",
      id: "KOAK",
      closeSheet: true,
    });
    assert.deepEqual(resolveMobileSheetSelectionTransition("aircraft", "   "), {
      id: "",
      closeSheet: false,
    });
  }

  {
    assert.deepEqual(
      resolveNearMePillMotion({ speedMps: 20, headingDeg: 90, speedUnit: "kmh" }),
      { speed: "72 km/h", heading: "090°", headingDeg: 90 },
    );
    assert.deepEqual(
      resolveNearMePillMotion({ speedMps: 20, headingDeg: 271.4, speedUnit: "mph" }),
      { speed: "45 mph", heading: "271°", headingDeg: 271.4 },
    );
    // Standing still: GPS reports 0 m/s and often no heading.
    assert.deepEqual(
      resolveNearMePillMotion({ speedMps: 0, headingDeg: null, speedUnit: "kmh" }),
      { speed: "0 km/h", heading: null, headingDeg: null },
    );
    // No fix at all: both readouts fall back to a dash at the call site.
    for (const value of [null, undefined, Number.NaN, -1, ""]) {
      assert.deepEqual(
        resolveNearMePillMotion({ speedMps: value, headingDeg: value, speedUnit: "kmh" }),
        { speed: null, heading: null, headingDeg: null },
      );
    }
  }

  console.log("mobileSecondaryViewModel.test.ts ok");

  // The pill arrow turns through north the short way and keeps one continuous
  // rotation, so its CSS transition never spins back around the dial.
  assert.equal(unwrapHeadingRotation(null, 350), 350);
  assert.equal(unwrapHeadingRotation(350, 10), 370);
  assert.equal(unwrapHeadingRotation(370, 350), 350);
  assert.equal(unwrapHeadingRotation(10, 340), -20);
  assert.equal(unwrapHeadingRotation(725, 5), 725);
  assert.equal(unwrapHeadingRotation(90, null), null);
});
