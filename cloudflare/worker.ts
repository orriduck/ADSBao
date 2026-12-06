export type Env = CloudflareWorkerEnv;

const PROXIED_PREFIXES = ["/api/"] as const;
const PROXIED_EXACT_PATHS = new Set(["/api", "/health"]);
const RETIRED_NOT_FOUND_PATHS = new Set([
  "/ws",
  "/events",
  "/sitemap.xml",
  "/sitemap_index.xml",
]);
const NO_INDEX_HEADER_VALUE = "noindex, nofollow";

export function isProxiedPath(pathname: string) {
  return (
    PROXIED_EXACT_PATHS.has(pathname) ||
    PROXIED_PREFIXES.some((prefix) => pathname.startsWith(prefix))
  );
}

function isRetiredPath(pathname: string) {
  return RETIRED_NOT_FOUND_PATHS.has(pathname) || pathname.startsWith("/events/");
}

export function buildRuntimeEnvScript(env: Env) {
  const runtimeEnv = {
    VITE_NEW_RELIC_ACCOUNT_ID: env.VITE_NEW_RELIC_ACCOUNT_ID || "",
    VITE_NEW_RELIC_BROWSER_APP_ID: env.VITE_NEW_RELIC_BROWSER_APP_ID || "",
    VITE_NEW_RELIC_BROWSER_LICENSE_KEY:
      env.VITE_NEW_RELIC_BROWSER_LICENSE_KEY || "",
  };

  return `window.__ADSBAO_ENV__ = Object.assign({}, window.__ADSBAO_ENV__, ${JSON.stringify(runtimeEnv)});\n`;
}

function noStoreHeaders(contentType: string) {
  return {
    "Cache-Control": "no-store",
    "Content-Type": contentType,
    "X-Content-Type-Options": "nosniff",
    "X-Robots-Tag": NO_INDEX_HEADER_VALUE,
  };
}

function withNoIndexHeader(response: Response) {
  const headers = new Headers(response.headers);
  headers.set("X-Robots-Tag", NO_INDEX_HEADER_VALUE);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export async function handleRequest(request: Request, env: Env) {
  const { pathname } = new URL(request.url);

  if (isRetiredPath(pathname)) {
    return new Response(null, {
      status: 404,
      headers: {
        "Cache-Control": "no-store",
        "X-Robots-Tag": NO_INDEX_HEADER_VALUE,
      },
    });
  }

  if (pathname === "/runtime-env.js") {
    return new Response(buildRuntimeEnvScript(env), {
      headers: noStoreHeaders("application/javascript; charset=utf-8"),
    });
  }

  if (isProxiedPath(pathname)) {
    try {
      // Forward the original Request and pass the backend body stream through
      // untouched so EventSource streams remain streaming across the service binding.
      const upstream = await env.ADSBAO_BACKEND.fetch(request);
      return withNoIndexHeader(upstream);
    } catch {
      return Response.json(
        { error: "backend_unavailable" },
        {
          status: 502,
          headers: noStoreHeaders("application/json; charset=utf-8"),
        },
      );
    }
  }

  const assetResponse = await env.ASSETS.fetch(request);
  return withNoIndexHeader(assetResponse);
}

export default {
  fetch(request: Request, env: Env) {
    return handleRequest(request, env);
  },
};
