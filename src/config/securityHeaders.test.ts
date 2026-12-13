import assert from "node:assert/strict";

import { buildCloudflareHeadersFile } from "./securityHeaders";
import { test } from "vitest";

test("securityHeaders", async () => {
  const cloudflareHeaders = buildCloudflareHeadersFile();
  const csp = cloudflareHeaders.match(/Content-Security-Policy: (.*)/)?.[1];

  assert.ok(csp?.includes("connect-src 'self'"), "same-origin SSE must be allowed");
  assert.equal(csp?.includes("ws:"), false, "CSP must not retain WebSocket sources");
  assert.equal(csp?.includes("wss:"), false, "CSP must not retain WebSocket sources");

  assert.match(cloudflareHeaders, /^\/\*/);
  assert.match(cloudflareHeaders, /X-Robots-Tag: noindex, nofollow/);
  assert.match(cloudflareHeaders, /\/assets\/\*[\s\S]*max-age=31536000, immutable/);
  assert.match(cloudflareHeaders, /\/adsbao-version\.json[\s\S]*Cache-Control: no-store/);
  assert.match(cloudflareHeaders, /\/sw\.js[\s\S]*must-revalidate/);

  console.log("securityHeaders.test.ts ok");
});
