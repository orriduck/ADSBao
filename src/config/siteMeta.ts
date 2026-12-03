import packageJson from "../../package.json";

export const ADSBAO_SITE_VERSION = String(packageJson.version || "0.0.0")
  .trim()
  .replace(/^v/i, "");
