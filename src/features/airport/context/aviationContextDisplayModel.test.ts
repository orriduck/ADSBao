import assert from "node:assert/strict";

import { shouldUseNavaidCountTiles } from "./aviationContextDisplayModel";

assert.equal(
  shouldUseNavaidCountTiles({ fullTraceMode: true, zoom: 6 }),
  true,
);
assert.equal(
  shouldUseNavaidCountTiles({ fullTraceMode: true, zoom: 9 }),
  false,
);
assert.equal(
  shouldUseNavaidCountTiles({ fullTraceMode: false, zoom: 6 }),
  false,
);

console.log("aviationContextDisplayModel.test.ts ok");
