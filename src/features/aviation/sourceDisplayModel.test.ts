import assert from "node:assert/strict";
import {
  buildMapSourceStatusDisplay,
  formatAircraftFeedProvider,
  getAircraftFeedProviderHref,
} from "./sourceDisplayModel";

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
