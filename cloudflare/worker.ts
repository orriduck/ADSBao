import { parseFaaNasStatusXml } from "../src/models/airport/nasStatusModel";

export type Env = CloudflareWorkerEnv;

const FAA_NAS_STATUS_URL = "https://nasstatus.faa.gov/api/airport-status-information";
const FAA_NAS_STATUS_PATH = "/api/nas-status";
const FAA_NAS_CACHE_TTL_S = 120;
const FAA_NAS_TIMEOUT_MS = 4_000;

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

async function handleFaaNasStatus(request: Request): Promise<Response> {
  const cache =
    typeof caches !== "undefined"
      ? (caches as unknown as { default?: Cache }).default
      : undefined;
  const cacheKey = new Request(request.url, { method: "GET" });
  if (cache) {
    const cached = await cache.match(cacheKey);
    if (cached) return withNoIndexHeader(cached);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FAA_NAS_TIMEOUT_MS);
  try {
    const upstream = await fetch(FAA_NAS_STATUS_URL, {
      signal: controller.signal,
      headers: {
        Accept: "application/xml, text/xml",
        "User-Agent": "ADSBao/1.0 (+https://adsbao.dev)",
      },
    });
    if (!upstream.ok) {
      return Response.json(
        { updatedAt: null, airports: {} },
        {
          status: 200,
          headers: {
            "Cache-Control": "public, max-age=30",
            "Content-Type": "application/json; charset=utf-8",
            "X-Content-Type-Options": "nosniff",
            "X-Robots-Tag": NO_INDEX_HEADER_VALUE,
          },
        },
      );
    }
    const xml = await upstream.text();
    const snapshot = parseFaaNasStatusXml(xml);
    const response = Response.json(snapshot, {
      status: 200,
      headers: {
        "Cache-Control": `public, max-age=${FAA_NAS_CACHE_TTL_S}, s-maxage=${FAA_NAS_CACHE_TTL_S}`,
        "Content-Type": "application/json; charset=utf-8",
        "X-Content-Type-Options": "nosniff",
        "X-Robots-Tag": NO_INDEX_HEADER_VALUE,
      },
    });
    if (cache) {
      await cache.put(cacheKey, response.clone()).catch(() => {});
    }
    return response;
  } catch {
    return Response.json(
      { updatedAt: null, airports: {} },
      {
        status: 200,
        headers: {
          "Cache-Control": "public, max-age=30",
          "Content-Type": "application/json; charset=utf-8",
          "X-Content-Type-Options": "nosniff",
          "X-Robots-Tag": NO_INDEX_HEADER_VALUE,
        },
      },
    );
  } finally {
    clearTimeout(timer);
  }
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

  if (pathname === FAA_NAS_STATUS_PATH && request.method === "GET") {
    return handleFaaNasStatus(request);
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
