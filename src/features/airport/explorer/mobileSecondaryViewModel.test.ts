import assert from "node:assert/strict";

import {
  MOBILE_SECONDARY_SHEET_DEFAULT_SNAP,
  MOBILE_SECONDARY_SHEET_EXPANDED_SNAP,
  MOBILE_SECONDARY_SHEET_SNAP_POINTS,
  resolveMobilePrimaryPillSummary,
  resolveMobileSecondarySheetViewportMetrics,
  resolveMobileSheetSelectionTransition,
} from "./mobileSecondaryViewModel";

assert.deepEqual(MOBILE_SECONDARY_SHEET_SNAP_POINTS, [0.62, 0.92]);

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
  assert.equal(resting.effectiveSnapPoint, 0.62);
  assert.equal(resting.visibleSheetHeightPx, 523);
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
  assert.equal(keyboardActive.visibleSheetHeightPx, 440);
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

console.log("mobileSecondaryViewModel.test.ts ok");
