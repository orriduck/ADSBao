import { resolveAircraftDisplayModel } from "@/models/aircraft/aircraftTypeDisplayModel";

export const TEMPLATES = ["none", "previewCard", "lowerThird"] as const;
export type PlaneHunterTemplate = (typeof TEMPLATES)[number];
export const TEMPLATE_ROTATIONS = [0, 90, 180, 270] as const;
export type TemplateRotation = (typeof TEMPLATE_ROTATIONS)[number];

const PLANE_HUNTER_TYPE_MAX_LEN = 14;
const CAMERA_ZOOM_UI_MAX = 4;
export const PLANE_DIRECTION_ALIGNED_DEG = 8;

export type CameraZoomRange = {
  min: number;
  max: number;
  step: number;
  supported: boolean;
};

export type CameraFacing = "user" | "environment" | "unknown";

export type CameraDeviceOption = {
  deviceId: string;
  label: string;
  index: number;
  facing: CameraFacing;
};

type CameraZoomCapability = {
  min?: number;
  max?: number;
  step?: number;
};

export type ZoomableVideoTrack = MediaStreamTrack & {
  getCapabilities?: () => MediaTrackCapabilities & {
    zoom?: CameraZoomCapability;
  };
  getSettings?: () => MediaTrackSettings & {
    zoom?: number;
  };
};

export type PlaneDirection = {
  available: boolean;
  aligned: boolean;
  heading: number;
  relative: number;
};

export const DEFAULT_CAMERA_ZOOM_RANGE: CameraZoomRange = {
  min: 1,
  max: 1,
  step: 0.1,
  supported: false,
};

export const MOCK_CAMERA_ZOOM_RANGE: CameraZoomRange = {
  min: 1,
  max: 4,
  step: 0.1,
  supported: true,
};

export const MOCK_CAMERA_DEVICES: CameraDeviceOption[] = [
  { deviceId: "mock-wide", label: "Wide 24mm (1x)", index: 1, facing: "environment" },
  { deviceId: "mock-tele", label: "Telephoto 77mm (3x)", index: 2, facing: "environment" },
];

const TPL_PAPER = "rgb(248, 248, 250)";
const TPL_INK = "rgb(20, 20, 22)";
const TPL_NEUTRAL = "rgb(228, 229, 234)";
export const TPL_YELLOW = "#ffd60a";
export const TPL_FONT =
  '"ADSBao Digits", "Frutiger LT Pro", "Noto Sans SC", -apple-system, BlinkMacSystemFont, system-ui, sans-serif';

export type AircraftLabels = ReturnType<typeof getAircraftLabels>;

export function isPlaneHunterMockEnabled() {
  if (typeof window === "undefined") return false;
  const param = new URLSearchParams(window.location.search).get("mockCamera");
  return param === "1" || param === "true" || param === "open";
}

function normalizeLabel(value: unknown, fallback = "") {
  const label = String(value || "").trim();
  return label || fallback;
}

export function normalizeNumber(value: unknown) {
  const numberValue = Number(value);
  return Number.isFinite(numberValue) ? numberValue : null;
}

export function mergeStickyAircraft(
  prev: Record<string, any> | null | undefined,
  next: Record<string, any> | null | undefined,
): Record<string, any> | null {
  if (!next) return prev ?? null;
  if (!prev) return next;
  const merged: Record<string, any> = { ...prev };
  for (const key of Object.keys(next)) {
    const value = next[key];
    if (value !== null && value !== undefined && value !== "") {
      merged[key] = value;
    }
  }
  return merged;
}

export function getAircraftLabels(aircraft: Record<string, any> | null | undefined) {
  const callsign = normalizeLabel(
    aircraft?.callsign,
    normalizeLabel(aircraft?.icao24, "UNKNOWN"),
  ).toUpperCase();
  const route =
    normalizeLabel(aircraft?.flightRouteLabel) ||
    normalizeLabel(aircraft?.route) ||
    [aircraft?.origin, aircraft?.destination]
      .map((item) => normalizeLabel(item).toUpperCase())
      .filter(Boolean)
      .join(" → ");
  const typeDisplay = resolveAircraftDisplayModel(aircraft ?? {});
  const resolvedType =
    typeDisplay.icaoType || typeDisplay.shortName || typeDisplay.category || "";
  const type =
    resolvedType.length > PLANE_HUNTER_TYPE_MAX_LEN
      ? `${resolvedType.slice(0, PLANE_HUNTER_TYPE_MAX_LEN - 1).trimEnd()}…`
      : resolvedType;
  const speed = normalizeNumber(
    aircraft?.velocity ?? aircraft?.gs ?? aircraft?.speed,
  );
  const altitude = normalizeNumber(
    aircraft?.altitude ?? aircraft?.alt_baro ?? aircraft?.alt_geom,
  );
  const verticalRate = normalizeNumber(
    aircraft?.baroRate ?? aircraft?.baro_rate ?? aircraft?.verticalRate,
  );

  return {
    callsign,
    route,
    type: type.toUpperCase(),
    category: normalizeLabel(aircraft?.category).toUpperCase(),
    speedLabel: speed !== null ? `${Math.round(speed)} KT` : "",
    altitudeLabel:
      altitude !== null ? `${Math.round(altitude).toLocaleString()} FT` : "",
    phase:
      verticalRate === null
        ? ""
        : verticalRate > 256
          ? "CLIMB"
          : verticalRate < -256
            ? "DESCENT"
            : "CRUISE",
  };
}

export function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = src;
  });
}

export function getPrimaryVideoTrack(stream: MediaStream | null) {
  return (stream?.getVideoTracks()[0] || null) as ZoomableVideoTrack | null;
}

function detectCameraFacing(device: MediaDeviceInfo): CameraFacing {
  const facingModes = (device as InputDeviceInfo).getCapabilities?.().facingMode;
  const reported = Array.isArray(facingModes) ? facingModes[0] : undefined;
  if (reported === "user" || reported === "environment") return reported;
  const label = String(device.label || "").toLowerCase();
  if (/front|user|face\s?time|selfie|前/.test(label)) return "user";
  if (/back|rear|environment|world|后/.test(label)) return "environment";
  return "unknown";
}

export async function listCameraDeviceOptions(): Promise<CameraDeviceOption[]> {
  if (
    typeof navigator === "undefined" ||
    !navigator.mediaDevices?.enumerateDevices
  ) {
    return [];
  }
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices
    .filter((device) => device.kind === "videoinput" && device.deviceId)
    .map((device, index) => ({
      deviceId: device.deviceId,
      label: String(device.label || "").trim(),
      index: index + 1,
      facing: detectCameraFacing(device),
    }));
}

export function selectSwitchableCameras(devices: CameraDeviceOption[]) {
  const nonFront = devices.filter((device) => device.facing !== "user");
  return nonFront.length > 0 ? nonFront : devices;
}

export function resolveSystemCameraZoomRange(track: ZoomableVideoTrack | null): CameraZoomRange {
  const capabilities = track?.getCapabilities?.() as
    | (MediaTrackCapabilities & { zoom?: CameraZoomCapability })
    | undefined;
  const capability = capabilities?.zoom;
  const min = Number(capability?.min);
  const max = Number(capability?.max);
  const step = Number(capability?.step);
  if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) {
    return DEFAULT_CAMERA_ZOOM_RANGE;
  }
  return {
    min,
    max: Math.max(min, Math.min(max, CAMERA_ZOOM_UI_MAX)),
    step: Number.isFinite(step) && step > 0 ? step : 0.1,
    supported: true,
  };
}

export function clampCameraZoom(value: number, range: CameraZoomRange) {
  const min = Number.isFinite(range.min) ? range.min : 1;
  const max = Number.isFinite(range.max) ? range.max : min;
  return Math.min(Math.max(value, min), Math.max(min, max));
}

export async function applySystemCameraZoom(
  stream: MediaStream | null,
  zoom: number,
  range: CameraZoomRange,
) {
  if (!range.supported) return;
  const track = getPrimaryVideoTrack(stream);
  if (!track?.applyConstraints) return;
  await track.applyConstraints({
    advanced: [{ zoom: clampCameraZoom(zoom, range) } as MediaTrackConstraintSet],
  });
}

export function getCameraZoomStops(range: CameraZoomRange) {
  if (!range.supported) return [1];
  const stops = [1, 2, 4]
    .filter((value) => value >= range.min && value <= range.max)
    .map((value) => Number(value.toFixed(1)));
  return Array.from(new Set(stops));
}

export function formatCameraZoom(value: number) {
  return `${value.toFixed(value % 1 === 0 ? 0 : 1)}x`;
}

export function canvasToBlob(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Could not render image"));
    }, "image/png");
  });
}

function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function roundedRectCorners(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  tl: number,
  tr: number,
  br: number,
  bl: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + tl, y);
  ctx.lineTo(x + w - tr, y);
  ctx.arcTo(x + w, y, x + w, y + tr, tr);
  ctx.lineTo(x + w, y + h - br);
  ctx.arcTo(x + w, y + h, x + w - br, y + h, br);
  ctx.lineTo(x + bl, y + h);
  ctx.arcTo(x, y + h, x, y + h - bl, bl);
  ctx.lineTo(x, y + tl);
  ctx.arcTo(x, y, x + tl, y, tl);
  ctx.closePath();
}

function splitRoute(route: string): [string, string] | null {
  if (!route) return null;
  const parts = route
    .split(/→|—|–|-|>/)
    .map((part) => part.trim())
    .filter(Boolean);
  return parts.length >= 2 ? [parts[0], parts[parts.length - 1]] : null;
}

export function drawTemplate(
  context: CanvasRenderingContext2D,
  template: PlaneHunterTemplate,
  labels: AircraftLabels,
  width: number,
  height: number,
  templateRotation: TemplateRotation,
) {
  context.save();
  if (templateRotation === 90) {
    context.translate(width, 0);
    context.rotate(Math.PI / 2);
    [width, height] = [height, width];
  } else if (templateRotation === 180) {
    context.translate(width, height);
    context.rotate(Math.PI);
  } else if (templateRotation === 270) {
    context.translate(0, height);
    context.rotate(-Math.PI / 2);
    [width, height] = [height, width];
  }

  const unit = Math.min(width, height);
  const pad = unit * 0.024;
  context.textBaseline = "alphabetic";

  if (template === "previewCard") {
    const cardW = Math.min(width - pad * 2, unit * 0.36);
    const ip = cardW * 0.06;
    const innerW = cardW - ip * 2;
    const radius = unit * 0.02;
    const creditSize = cardW * 0.045;
    const nameSize = cardW * 0.15;
    const routeSize = cardW * 0.058;
    const blockW = cardW * 0.3;
    const bandH = cardW * 0.19;
    const gap = cardW * 0.034;
    const hasRoute = Boolean(labels.route);

    let panelH = ip + creditSize + gap + nameSize * 0.72 + gap + bandH;
    if (hasRoute) panelH += gap * 0.7 + routeSize;

    const panelX = width - cardW - pad;
    const panelY = height - panelH - pad;
    const left = panelX + ip;
    const right = panelX + cardW - ip;

    context.fillStyle = TPL_PAPER;
    roundedRect(context, panelX, panelY, cardW, panelH, radius);
    context.fill();
    context.strokeStyle = "rgba(20, 20, 22, 0.10)";
    context.lineWidth = Math.max(1, unit * 0.0008);
    roundedRect(context, panelX, panelY, cardW, panelH, radius);
    context.stroke();

    context.textAlign = "left";
    let y = panelY + ip + creditSize;
    context.fillStyle = "rgba(20, 20, 22, 0.45)";
    context.font = `500 ${creditSize}px ${TPL_FONT}`;
    context.fillText("✈ ADSBAO", left, y, innerW);

    y += gap + nameSize * 0.72;
    context.fillStyle = TPL_INK;
    context.font = `700 ${nameSize}px ${TPL_FONT}`;
    context.fillText(labels.callsign, left, y, innerW);

    if (hasRoute) {
      y += gap * 0.7 + routeSize;
      context.fillStyle = "rgba(20, 20, 22, 0.54)";
      context.font = `500 ${routeSize}px ${TPL_FONT}`;
      context.fillText(labels.route, left, y, innerW);
    }

    const bandTop = panelY + panelH - bandH;
    context.fillStyle = TPL_NEUTRAL;
    roundedRectCorners(context, panelX, bandTop, blockW, bandH, 0, radius * 0.7, 0, radius);
    context.fill();
    if (labels.type) {
      context.fillStyle = TPL_INK;
      context.textAlign = "center";
      context.font = `600 ${bandH * 0.44}px ${TPL_FONT}`;
      context.fillText(labels.type, panelX + blockW / 2, bandTop + bandH * 0.65, blockW * 0.84);
      context.textAlign = "left";
    }
    const flightLine = [labels.speedLabel, labels.altitudeLabel, labels.category]
      .filter(Boolean)
      .join("  ·  ");
    if (flightLine) {
      const dataX = panelX + blockW + ip * 0.9;
      context.fillStyle = "rgba(20, 20, 22, 0.82)";
      context.font = `500 ${bandH * 0.28}px ${TPL_FONT}`;
      context.fillText(flightLine, dataX, bandTop + bandH * 0.64, right - dataX);
    }
  }

  if (template === "lowerThird") {
    const barW = width;
    const barH = unit * 0.068;
    const barY = height - barH;
    const ip = unit * 0.03;
    const codes = splitRoute(labels.route);

    context.fillStyle = "rgba(16, 16, 18, 0.92)";
    context.fillRect(0, barY, barW, barH);
    context.fillStyle = "rgba(255, 255, 255, 0.12)";
    context.fillRect(0, barY, barW, Math.max(1, unit * 0.0012));

    const statusW = Math.min(barW * 0.2, unit * 0.24);
    const statusX = barW - statusW;
    const phase = labels.phase || (codes ? "EN ROUTE" : "TRACKING");
    context.fillStyle = TPL_PAPER;
    context.fillRect(statusX, barY, statusW, barH);
    context.fillStyle = TPL_INK;
    context.textAlign = "center";
    context.font = `600 ${barH * 0.32}px ${TPL_FONT}`;
    context.fillText(phase, statusX + statusW / 2, barY + barH * 0.64, statusW * 0.86);
    context.textAlign = "left";

    const valueY = barY + barH * 0.64;
    context.fillStyle = TPL_PAPER;
    context.font = `500 ${barH * 0.4}px ${TPL_FONT}`;
    context.fillText("✈", ip, valueY);

    const dataLeft = ip + barH * 0.55;
    const dataRight = statusX - ip;
    const cols = [
      labels.callsign,
      labels.type,
      codes ? codes[1] : null,
      labels.altitudeLabel,
      labels.speedLabel,
    ].filter(Boolean) as string[];
    const colW = (dataRight - dataLeft) / Math.max(cols.length, 1);
    cols.forEach((value, index) => {
      context.fillStyle = index === 0 ? TPL_PAPER : "rgba(248, 248, 250, 0.82)";
      context.font = `${index === 0 ? 700 : 500} ${barH * 0.35}px ${TPL_FONT}`;
      context.fillText(value, dataLeft + colW * index, valueY, colW - ip * 0.4);
    });
  }

  context.restore();
}

export async function ensureTemplateFonts() {
  if (typeof document === "undefined" || !document.fonts?.load) return;
  await Promise.all(
    ["500", "600", "700"].map((weight) =>
      document.fonts.load(`${weight} 24px "Frutiger LT Pro"`).catch(() => undefined),
    ),
  );
}
