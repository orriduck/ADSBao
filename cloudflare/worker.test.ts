import assert from "node:assert/strict";
import {
  buildRuntimeEnvScript,
  handleRequest,
  isProxiedPath,
  type Env,
} from "./worker";

assert.equal(isProxiedPath("/api/airport/KBOS"), true);
assert.equal(isProxiedPath("/events/nearby/callsign/DAL1576"), false);
assert.equal(isProxiedPath("/health"), true);
assert.equal(isProxiedPath("/airport/KBOS"), false);

const runtimeScript = buildRuntimeEnvScript({
  ASSETS: { fetch },
  ADSBAO_BACKEND: { fetch },
  VITE_NEW_RELIC_ACCOUNT_ID: "123",
  VITE_NEW_RELIC_BROWSER_APP_ID: "456",
  VITE_NEW_RELIC_BROWSER_LICENSE_KEY: 'quote"safe',
});
assert.match(runtimeScript, /VITE_NEW_RELIC_ACCOUNT_ID/);
assert.match(runtimeScript, /quote\\"safe/);

let assetRequest: Request | string | URL | null = null;
const env: Env = {
  ASSETS: {
    async fetch(request) {
      assetRequest = request;
      return new Response("asset");
    },
  },
  ADSBAO_BACKEND: {
    async fetch() {
      throw new Error("Unexpected backend request");
    },
  },
};

const assetResponse = await handleRequest(
  new Request("https://preview.example/airport/KBOS"),
  env,
);
assert.equal(await assetResponse.text(), "asset");
assert.equal(assetResponse.headers.get("x-robots-tag"), "noindex, nofollow");
assert.ok(assetRequest instanceof Request);

let proxiedRequest: Request | null = null;
const upstreamResponse = Response.json({ ac: [] });
const apiRequest = new Request(
  "https://preview.example/api/proxy/aircraft/positions/42.37/-71.01/80",
);
const proxiedResponse = await handleRequest(
  apiRequest,
  {
    ...env,
    ADSBAO_BACKEND: {
      async fetch(request) {
        assert.ok(request instanceof Request);
        proxiedRequest = request;
        return upstreamResponse;
      },
    },
  },
);
assert.equal(proxiedRequest, apiRequest);
assert.equal(
  proxiedRequest?.url,
  "https://preview.example/api/proxy/aircraft/positions/42.37/-71.01/80",
);
assert.equal(proxiedResponse.headers.get("x-robots-tag"), "noindex, nofollow");
assert.deepEqual(await proxiedResponse.json(), { ac: [] });

const retiredEventsResponse = await handleRequest(
  new Request("https://preview.example/events/nearby/coordinates/42.37/-71.01"),
  env,
);
assert.equal(retiredEventsResponse.status, 404);

const unavailableResponse = await handleRequest(
  new Request("https://preview.example/health"),
  env,
);
assert.equal(unavailableResponse.status, 502);
assert.equal(unavailableResponse.headers.get("cache-control"), "no-store");
assert.equal(unavailableResponse.headers.get("x-robots-tag"), "noindex, nofollow");

const retiredResponse = await handleRequest(
  new Request("https://preview.example/ws"),
  env,
);
assert.equal(retiredResponse.status, 404);
assert.equal(retiredResponse.headers.get("x-robots-tag"), "noindex, nofollow");

const sitemapResponse = await handleRequest(
  new Request("https://preview.example/sitemap.xml"),
  env,
);
assert.equal(sitemapResponse.status, 404);
assert.equal(sitemapResponse.headers.get("x-robots-tag"), "noindex, nofollow");

const runtimeEnvResponse = await handleRequest(
  new Request("https://preview.example/runtime-env.js"),
  env,
);
assert.equal(runtimeEnvResponse.status, 200);
assert.equal(runtimeEnvResponse.headers.get("x-robots-tag"), "noindex, nofollow");

console.log("cloudflare/worker.test.ts ok");
