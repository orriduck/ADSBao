import { ADSBAO_BRAND_PRECACHE_PATHS } from "../../config/brandAssets";

type ChunkLike = {
  isEntry?: boolean;
  moduleIds?: string[];
};

export const ADSBAO_PWA_CACHE_REVISION = "v3.38-brand-b1-1";

export const ADSBAO_OFFLINE_NAVIGATION_PATHS = [
  "/",
  "/about",
  "/mechanism",
] as const;

export const ADSBAO_PWA_PUBLIC_ASSET_PATHS = ADSBAO_BRAND_PRECACHE_PATHS;

export const ADSBAO_NETWORK_ONLY_PATHS = [
  "/adsbao-version.json",
] as const;

export const ADSBAO_NETWORK_ONLY_PREFIXES = [
  // EventSource URLs are nested under `/events/...`; never let the service
  // worker treat a live stream as a cacheable static response.
  "/events/",
  "/api/",
  "/debug",
  "/health",
] as const;

const STATIC_PAGE_MODULE_NEEDLES = [
  "/src/main.tsx",
  "/src/App.tsx",
  "/src/components/app-shell/DitherPageShell.tsx",
  "/src/components/screens/HomeScreen.tsx",
  "/src/components/about/AboutPanel.tsx",
  "/src/components/mechanism/MechanismPanel.tsx",
] as const;

export function shouldPrecacheViteChunk(chunk: ChunkLike) {
  if (chunk.isEntry) return true;
  const moduleIds = Array.isArray(chunk.moduleIds) ? chunk.moduleIds : [];
  return moduleIds.some((id) =>
    STATIC_PAGE_MODULE_NEEDLES.some((needle) => id.endsWith(needle)),
  );
}
