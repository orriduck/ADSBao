import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "vitest";

import { ADSBAO_BRAND_ASSETS } from "@/config/brandAssets";
import { buildCloudflareHeadersFile } from "@/config/securityHeaders";
import { ADSBAO_PWA_PUBLIC_ASSET_PATHS } from "@/mechanisms/pwa/pwaCachePolicy";
import { renderBrandMarkSvg } from "./brandMarkSvg";

const REPO_ROOT = resolve(import.meta.dirname, "../../..");
const PUBLIC_DIR = join(REPO_ROOT, "public");

function readPngHeader(bytes: Buffer): {
  width: number;
  height: number;
  colorType: number;
} {
  assert.equal(
    bytes.subarray(0, 8).toString("hex"),
    "89504e470d0a1a0a",
    "must be a valid PNG signature",
  );
  return {
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
    colorType: bytes.readUInt8(25),
  };
}

function sha256Short(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex").slice(0, 10);
}

test("brand assets match content hashes, dimensions, manifest, HTML links, and PWA precache", () => {
  const expectedPngs: Array<{
    url: string;
    size: number;
    opaque: boolean;
  }> = [
    { url: ADSBAO_BRAND_ASSETS.brandLogo512, size: 512, opaque: false },
    { url: ADSBAO_BRAND_ASSETS.icon512, size: 512, opaque: true },
    { url: ADSBAO_BRAND_ASSETS.icon192, size: 192, opaque: false },
    { url: ADSBAO_BRAND_ASSETS.appleIcon180, size: 180, opaque: true },
    { url: ADSBAO_BRAND_ASSETS.favicon32, size: 32, opaque: false },
  ];

  for (const item of expectedPngs) {
    const filePath = join(PUBLIC_DIR, item.url.slice(1));
    const bytes = readFileSync(filePath);
    const hashMatch = item.url.match(/\.([0-9a-f]{10})\.png$/);
    assert.ok(hashMatch, `expected 10-char content hash in ${item.url}`);
    assert.equal(sha256Short(bytes), hashMatch[1], `hash mismatch for ${item.url}`);

    const header = readPngHeader(bytes);
    assert.equal(header.width, item.size, `width mismatch for ${item.url}`);
    assert.equal(header.height, item.size, `height mismatch for ${item.url}`);
    if (item.opaque) {
      assert.equal(header.colorType, 2, `${item.url} must be opaque RGB PNG`);
    } else {
      assert.equal(header.colorType, 6, `${item.url} must be RGBA PNG`);
    }
  }

  const manifestBytes = readFileSync(
    join(PUBLIC_DIR, ADSBAO_BRAND_ASSETS.manifest.slice(1)),
  );
  const manifestHashMatch = ADSBAO_BRAND_ASSETS.manifest.match(
    /\.([0-9a-f]{10})\.webmanifest$/,
  );
  assert.ok(manifestHashMatch);
  assert.equal(sha256Short(manifestBytes), manifestHashMatch[1]);

  const manifest = JSON.parse(manifestBytes.toString("utf8")) as {
    icons: Array<{ src: string; sizes: string }>;
  };
  const iconSrcs = manifest.icons.map((icon) => icon.src);
  assert.ok(iconSrcs.includes(ADSBAO_BRAND_ASSETS.icon192));
  assert.ok(iconSrcs.includes(ADSBAO_BRAND_ASSETS.icon512));
  assert.ok(iconSrcs.includes(ADSBAO_BRAND_ASSETS.appleIcon180));

  const indexHtml = readFileSync(join(REPO_ROOT, "index.html"), "utf8");
  assert.ok(indexHtml.includes(`href="${ADSBAO_BRAND_ASSETS.manifest}"`));
  assert.ok(indexHtml.includes(`href="${ADSBAO_BRAND_ASSETS.appleIcon180}"`));
  assert.ok(indexHtml.includes(`href="${ADSBAO_BRAND_ASSETS.favicon32}"`));
  assert.ok(indexHtml.includes(`href="${ADSBAO_BRAND_ASSETS.icon192}"`));

  for (const url of Object.values(ADSBAO_BRAND_ASSETS)) {
    assert.ok(
      (ADSBAO_PWA_PUBLIC_ASSET_PATHS as readonly string[]).includes(url),
      `${url} must be precached by the service worker`,
    );
  }

  const headersFile = buildCloudflareHeadersFile();
  assert.ok(headersFile.includes(ADSBAO_BRAND_ASSETS.manifest));

  const roundedSvg = renderBrandMarkSvg({ rounded: true });
  const squareSvg = renderBrandMarkSvg({ rounded: false });
  assert.ok(roundedSvg.includes('rx="112"'));
  assert.ok(squareSvg.includes('rx="0"'));
});
