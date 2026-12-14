import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { renderBrandMarkSvg } from "../src/components/brand/brandMarkSvg";

interface AssetTarget {
  key: "brandLogo512" | "icon512" | "icon192" | "appleIcon180" | "favicon32";
  dir: string;
  prefix: string;
  size: number;
  rounded: boolean;
  opaque: boolean;
}

const REPO_ROOT = resolve(import.meta.dirname, "..");
const PUBLIC_DIR = join(REPO_ROOT, "public");
const INDEX_HTML_PATH = join(REPO_ROOT, "index.html");
const BRAND_ASSETS_TS_PATH = join(REPO_ROOT, "src/config/brandAssets.ts");

const ASSET_TARGETS: readonly AssetTarget[] = [
  {
    key: "brandLogo512",
    dir: "brand",
    prefix: "adsbao-logo",
    size: 512,
    rounded: true,
    opaque: false,
  },
  {
    key: "icon512",
    dir: "",
    prefix: "icon",
    size: 512,
    rounded: false,
    opaque: true,
  },
  {
    key: "icon192",
    dir: "",
    prefix: "icon-192",
    size: 192,
    rounded: true,
    opaque: false,
  },
  {
    key: "appleIcon180",
    dir: "",
    prefix: "apple-icon",
    size: 180,
    rounded: false,
    opaque: true,
  },
  {
    key: "favicon32",
    dir: "",
    prefix: "favicon-32",
    size: 32,
    rounded: true,
    opaque: false,
  },
] as const;

function resolveChromeBinary(): string {
  const candidates = [
    process.env.ADSBAO_CHROME_PATH,
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
  ].filter((candidate): candidate is string => Boolean(candidate));

  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  throw new Error(
    "Chrome/Chromium binary not found. Set ADSBAO_CHROME_PATH to rasterize brand SVGs.",
  );
}

function sha256Short(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex").slice(0, 10);
}

function rasterizeTarget(
  chromePath: string,
  workDir: string,
  target: AssetTarget,
): Buffer {
  const svg = renderBrandMarkSvg({
    rounded: target.rounded,
    idPrefix: `adsbao-${target.key}`,
  });
  const htmlPath = join(workDir, `${target.key}.html`);
  const rawPngPath = join(workDir, `${target.key}.raw.png`);
  const finalPngPath = join(workDir, `${target.key}.final.png`);

  const viewportSize = Math.max(target.size, 512);
  const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  html, body {
    margin: 0;
    padding: 0;
    width: ${viewportSize}px;
    height: ${viewportSize}px;
    overflow: hidden;
    background: transparent;
  }
  svg {
    display: block;
    width: ${target.size}px;
    height: ${target.size}px;
  }
</style>
</head>
<body>${svg}</body>
</html>`;

  writeFileSync(htmlPath, html, "utf8");

  execFileSync(
    chromePath,
    [
      "--headless=new",
      "--disable-gpu",
      "--hide-scrollbars",
      "--force-device-scale-factor=1",
      "--default-background-color=00000000",
      `--window-size=${viewportSize},${viewportSize}`,
      `--screenshot=${rawPngPath}`,
      pathToFileURL(htmlPath).href,
    ],
    { stdio: "pipe" },
  );

  const mode = target.opaque ? "RGB" : "RGBA";
  const pythonScript = [
    "import sys",
    "from PIL import Image",
    "src, dst, size_str, mode = sys.argv[1:5]",
    "size = int(size_str)",
    "im = Image.open(src)",
    "if im.size != (size, size):",
    "    im = im.crop((0, 0, size, size))",
    "if mode == 'RGB':",
    "    im = im.convert('RGB')",
    "else:",
    "    im = im.convert('RGBA')",
    "    if im.getpixel((0, 0))[3] != 0:",
    "        raise SystemExit(f'expected transparent corner for {dst}, got {im.getpixel((0, 0))}')",
    "im.save(dst, format='PNG', optimize=True)",
  ].join("\n");

  execFileSync(
    "python3",
    ["-c", pythonScript, rawPngPath, finalPngPath, String(target.size), mode],
    { stdio: "pipe" },
  );

  return readFileSync(finalPngPath);
}

function purgeOldHashedFiles(dirPath: string, prefix: string, ext: string): void {
  const pattern = new RegExp(`^${prefix}\\.[0-9a-f]{10}\\.${ext}$`);
  for (const name of readdirSync(dirPath)) {
    if (pattern.test(name)) {
      rmSync(join(dirPath, name));
    }
  }
}

function buildManifestJson(assets: Record<AssetTarget["key"], string>): string {
  const manifest = {
    id: "/",
    name: "ADSBao - Airport weather and traffic context",
    short_name: "ADSBao",
    description:
      "Airport context with METAR weather, nearby aircraft, route hints, and map overlays.",
    lang: "en",
    dir: "ltr",
    start_url: "/",
    scope: "/",
    display: "standalone",
    display_override: ["standalone", "browser"],
    background_color: "#08090c",
    theme_color: "#08090c",
    categories: ["travel", "navigation", "utilities"],
    icons: [
      {
        src: assets.icon192,
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: assets.icon512,
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: assets.icon512,
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: assets.appleIcon180,
        sizes: "180x180",
        type: "image/png",
        purpose: "any",
      },
    ],
  };

  return `${JSON.stringify(manifest, null, 2)}\n`;
}

function writeBrandAssetsModule(
  manifestPath: string,
  assets: Record<AssetTarget["key"], string>,
): void {
  const content = `// Generated by scripts/build-brand-assets.ts. Do not edit hashes by hand.
export const ADSBAO_BRAND_ASSETS = {
  manifest: "${manifestPath}",
  icon512: "${assets.icon512}",
  icon192: "${assets.icon192}",
  favicon32: "${assets.favicon32}",
  appleIcon180: "${assets.appleIcon180}",
  brandLogo512: "${assets.brandLogo512}",
} as const;

export const ADSBAO_BRAND_PRECACHE_PATHS = [
  ADSBAO_BRAND_ASSETS.manifest,
  ADSBAO_BRAND_ASSETS.icon512,
  ADSBAO_BRAND_ASSETS.icon192,
  ADSBAO_BRAND_ASSETS.favicon32,
  ADSBAO_BRAND_ASSETS.appleIcon180,
  ADSBAO_BRAND_ASSETS.brandLogo512,
] as const;
`;
  writeFileSync(BRAND_ASSETS_TS_PATH, content, "utf8");
}

function updateIndexHtml(
  manifestPath: string,
  assets: Record<AssetTarget["key"], string>,
): void {
  const html = readFileSync(INDEX_HTML_PATH, "utf8");
  const updated = html
    .replace(
      /<link rel="manifest" href="\/manifest\.[0-9a-f]{10}\.webmanifest" \/>/,
      `<link rel="manifest" href="${manifestPath}" />`,
    )
    .replace(
      /<link rel="apple-touch-icon" href="\/apple-icon\.[0-9a-f]{10}\.png" sizes="180x180" \/>/,
      `<link rel="apple-touch-icon" href="${assets.appleIcon180}" sizes="180x180" />`,
    )
    .replace(
      /<link rel="icon" href="\/favicon-32\.[0-9a-f]{10}\.png" type="image\/png" sizes="32x32" \/>/,
      `<link rel="icon" href="${assets.favicon32}" type="image/png" sizes="32x32" />`,
    )
    .replace(
      /<link rel="icon" href="\/icon-192\.[0-9a-f]{10}\.png" type="image\/png" sizes="192x192" \/>/,
      `<link rel="icon" href="${assets.icon192}" type="image/png" sizes="192x192" />`,
    );

  if (updated === html && !html.includes(manifestPath)) {
    throw new Error("Failed to update brand link tags in index.html");
  }
  writeFileSync(INDEX_HTML_PATH, updated, "utf8");
}

function main(): void {
  const chromePath = resolveChromeBinary();
  const workDir = mkdtempSync(join(tmpdir(), "adsbao-brand-"));

  try {
    const generatedPaths = {} as Record<AssetTarget["key"], string>;

    for (const target of ASSET_TARGETS) {
      const pngBytes = rasterizeTarget(chromePath, workDir, target);
      const hash = sha256Short(pngBytes);
      const targetDir = target.dir ? join(PUBLIC_DIR, target.dir) : PUBLIC_DIR;
      purgeOldHashedFiles(targetDir, target.prefix, "png");

      const filename = `${target.prefix}.${hash}.png`;
      writeFileSync(join(targetDir, filename), pngBytes);

      const publicUrl = target.dir ? `/${target.dir}/${filename}` : `/${filename}`;
      generatedPaths[target.key] = publicUrl;
      console.log(
        `${publicUrl.padEnd(38)} ${target.size}x${target.size} ${target.opaque ? "RGB " : "RGBA"} ${pngBytes.length} bytes`,
      );
    }

    const manifestJson = buildManifestJson(generatedPaths);
    const manifestHash = sha256Short(Buffer.from(manifestJson, "utf8"));
    purgeOldHashedFiles(PUBLIC_DIR, "manifest", "webmanifest");
    const manifestFilename = `manifest.${manifestHash}.webmanifest`;
    writeFileSync(join(PUBLIC_DIR, manifestFilename), manifestJson, "utf8");
    const manifestUrl = `/${manifestFilename}`;
    console.log(
      `${manifestUrl.padEnd(38)} manifest  ${Buffer.byteLength(manifestJson)} bytes`,
    );

    writeBrandAssetsModule(manifestUrl, generatedPaths);
    updateIndexHtml(manifestUrl, generatedPaths);
    console.log("Updated src/config/brandAssets.ts and index.html");
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}

main();
