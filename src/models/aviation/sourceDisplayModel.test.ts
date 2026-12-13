import assert from "node:assert/strict";
import {
  buildMapSourceStatusDisplay,
  formatAircraftFeedProvider,
  getAircraftFeedProviderHref,
  resolveFeedAge,
} from "@/models/aviation/sourceDisplayModel";
import { test } from "vitest";

test("sourceDisplayModel", async () => {
  assert.deepEqual(buildMapSourceStatusDisplay({ feedSource: "adsb.fi" }), {
    feedSource: "adsb.fi",
    feedSourceHref: "https://adsb.fi/",
    cachedLabel: "",
  });

  assert.deepEqual(buildMapSourceStatusDisplay({ feedSource: "adsb.lol" }), {
    feedSource: "adsb.lol",
    feedSourceHref: "https://www.adsb.lol/",
    cachedLabel: "",
  });

  assert.deepEqual(buildMapSourceStatusDisplay({ feedSource: "flyitalyadsb" }), {
    feedSource: "FlyItalyADSB (CC BY-SA 4.0)",
    feedSourceHref: "https://flyitalyadsb.com/",
    cachedLabel: "",
  });

  assert.deepEqual(buildMapSourceStatusDisplay({
    feedSource: "live",
    liveLabel: "Live feed",
  }), {
    feedSource: "Live feed",
    feedSourceHref: "",
    cachedLabel: "",
  });
  assert.equal(formatAircraftFeedProvider("fr24"), "Flightradar24");
  assert.equal(getAircraftFeedProviderHref("fr24"), "https://www.flightradar24.com/");

  assert.deepEqual(
    buildMapSourceStatusDisplay({
      feedSource: "adsb.fi",
      feedStatus: "infer",
      cachedLabel: "Cached",
    }),
    {
      feedSource: "adsb.fi",
      feedSourceHref: "https://adsb.fi/",
      cachedLabel: "Cached",
    },
  );

  assert.deepEqual(buildMapSourceStatusDisplay({ feedSource: "airplanes.live" }), {
    feedSource: "",
    feedSourceHref: "",
    cachedLabel: "",
  });

  assert.deepEqual(buildMapSourceStatusDisplay({ feedSource: "internal-fallback" }), {
    feedSource: "",
    feedSourceHref: "",
    cachedLabel: "",
  });

  console.log("sourceDisplayModel.test.ts ok");

  {
    const fetchedAt = Date.parse("2026-12-05T16:05:00Z");
    assert.deepEqual(resolveFeedAge(fetchedAt, fetchedAt + 3_400), { unit: "seconds", value: 3 });
    assert.deepEqual(resolveFeedAge(fetchedAt, fetchedAt + 59_999), { unit: "seconds", value: 59 });
    assert.deepEqual(resolveFeedAge(fetchedAt, fetchedAt + 60_000), { unit: "minutes", value: 1 });
    assert.deepEqual(resolveFeedAge(fetchedAt, fetchedAt + 3_599_000), { unit: "minutes", value: 59 });
    assert.deepEqual(resolveFeedAge(fetchedAt, fetchedAt + 7_260_000), { unit: "hours", value: 2 });
    assert.deepEqual(
      resolveFeedAge(fetchedAt, fetchedAt - 800),
      { unit: "seconds", value: 0 },
      "an upstream clock slightly ahead of the browser reads as fresh, not negative",
    );
    assert.equal(resolveFeedAge(Number.NaN, fetchedAt), null);
  }
});
