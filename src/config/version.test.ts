import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { APP_VERSION, APP_VERSION_TAG } from "./version";
import { ADSBAO_SITE_VERSION } from "./siteMeta";

const packageJson = JSON.parse(
  readFileSync(new URL("../../package.json", import.meta.url), "utf8"),
) as { version?: string };

assert.equal(APP_VERSION, packageJson.version);
assert.equal(APP_VERSION_TAG, `v${packageJson.version}`);
assert.equal(ADSBAO_SITE_VERSION, packageJson.version);

console.log("version.test.ts ok");
