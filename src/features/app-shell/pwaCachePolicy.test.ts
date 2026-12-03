import assert from "node:assert/strict";

import {
  isAdsbaoNetworkOnlyPath,
  isAdsbaoOfflineNavigationPath,
} from "./pwaCachePolicy";

assert.equal(isAdsbaoNetworkOnlyPath("/events/nearby/coordinates/42.36/-71.01"), true);
assert.equal(isAdsbaoNetworkOnlyPath("/events/nearby/callsign/DAL1576?locale=en"), true);
assert.equal(isAdsbaoNetworkOnlyPath("/adsbao-version.json"), true);
assert.equal(isAdsbaoNetworkOnlyPath("/assets/index.js"), false);

assert.equal(isAdsbaoOfflineNavigationPath("/"), true);
assert.equal(isAdsbaoOfflineNavigationPath("/about"), true);
assert.equal(isAdsbaoOfflineNavigationPath("/mechanism"), true);
assert.equal(isAdsbaoOfflineNavigationPath("/changelog"), false);

console.log("pwaCachePolicy.test.ts ok");
