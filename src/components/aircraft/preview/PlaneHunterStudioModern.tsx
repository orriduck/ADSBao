import {
  Camera,
  Check,
  CircleHelp,
  ImageIcon,
  Plane,
  RotateCcw,
  Share2,
  SwitchCamera,
  X,
  ZoomIn,
} from "lucide-react";
import {
  type ChangeEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { resolveAircraftDisplayModel } from "@/features/aircraft/aircraftTypeDisplayModel";
import { useI18n } from "@/features/app-shell/i18n/useI18n";
import { cn } from "@/lib/utils";

const TEMPLATES = ["none", "previewCard", "lowerThird"] as const;
type PlaneHunterTemplate = (typeof TEMPLATES)[number];
const TEMPLATE_ROTATIONS = [0, 90, 180, 270] as const;
type TemplateRotation = (typeof TEMPLATE_ROTATIONS)[number];

const PLANE_HUNTER_TYPE_MAX_LEN = 14;
const CAMERA_ZOOM_UI_MAX = 4;
const PLANE_DIRECTION_ALIGNED_DEG = 8;

type CameraZoomRange = {
  min: number;
  max: number;
  step: number;
  supported: boolean;
};

type CameraFacing = "user" | "environment" | "unknown";

type CameraDeviceOption = {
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

type ZoomableVideoTrack = MediaStreamTrack & {
  getCapabilities?: () => MediaTrackCapabilities & {
    zoom?: CameraZoomCapability;
  };
  getSettings?: () => MediaTrackSettings & {
    zoom?: number;
  };
};

type PlaneDirection = {
  available: boolean;
  aligned: boolean;
  heading: number;
  relative: number;
};

const DEFAULT_CAMERA_ZOOM_RANGE: CameraZoomRange = {
  min: 1,
  max: 1,
  step: 0.1,
  supported: false,
};

const MOCK_CAMERA_ZOOM_RANGE: CameraZoomRange = {
  min: 1,
  max: 4,
  step: 0.1,
  supported: true,
};

const MOCK_CAMERA_DEVICES: CameraDeviceOption[] = [
  { deviceId: "mock-wide", label: "Wide 24mm (1x)", index: 1, facing: "environment" },
  { deviceId: "mock-tele", label: "Telephoto 77mm (3x)", index: 2, facing: "environment" },
];

const TPL_PAPER = "rgb(248, 248, 250)";
const TPL_INK = "rgb(20, 20, 22)";
const TPL_NEUTRAL = "rgb(228, 229, 234)";
const TPL_YELLOW = "#ffd60a";
const TPL_FONT = '"Figtree", "Noto Sans SC", -apple-system, BlinkMacSystemFont, system-ui, sans-serif';

type PlaneHunterTranslator = ReturnType<typeof useI18n>["t"];
type AircraftLabels = ReturnType<typeof getAircraftLabels>;

export function isPlaneHunterMockEnabled() {
  if (typeof window === "undefined") return false;
  const param = new URLSearchParams(window.location.search).get("mockCamera");
  return param === "1" || param === "true" || param === "open";
}

function normalizeLabel(value: unknown, fallback = "") {
  const label = String(value || "").trim();
  return label || fallback;
}

function normalizeNumber(value: unknown) {
  const numberValue = Number(value);
  return Number.isFinite(numberValue) ? numberValue : null;
}

function mergeStickyAircraft(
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

function getAircraftLabels(aircraft: Record<string, any> | null | undefined) {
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

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = src;
  });
}

function getPrimaryVideoTrack(stream: MediaStream | null) {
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

async function listCameraDeviceOptions(): Promise<CameraDeviceOption[]> {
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

function selectSwitchableCameras(devices: CameraDeviceOption[]) {
  const nonFront = devices.filter((device) => device.facing !== "user");
  return nonFront.length > 0 ? nonFront : devices;
}

function resolveSystemCameraZoomRange(track: ZoomableVideoTrack | null): CameraZoomRange {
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

function clampCameraZoom(value: number, range: CameraZoomRange) {
  const min = Number.isFinite(range.min) ? range.min : 1;
  const max = Number.isFinite(range.max) ? range.max : min;
  return Math.min(Math.max(value, min), Math.max(min, max));
}

async function applySystemCameraZoom(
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

function getCameraZoomStops(range: CameraZoomRange) {
  if (!range.supported) return [1];
  const stops = [1, 2, 4]
    .filter((value) => value >= range.min && value <= range.max)
    .map((value) => Number(value.toFixed(1)));
  return Array.from(new Set(stops));
}

function formatCameraZoom(value: number) {
  return `${value.toFixed(value % 1 === 0 ? 0 : 1)}x`;
}

function canvasToBlob(canvas: HTMLCanvasElement) {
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

function drawTemplate(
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

async function ensureTemplateFonts() {
  if (typeof document === "undefined" || !document.fonts?.load) return;
  await Promise.all(
    ["500", "600", "700"].map((weight) =>
      document.fonts.load(`${weight} 24px Figtree`).catch(() => undefined),
    ),
  );
}

function useLongPress({
  onTap,
  onHold,
  disabled = false,
  delay = 420,
}: {
  onTap: () => void;
  onHold: () => void;
  disabled?: boolean;
  delay?: number;
}) {
  const heldRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  const clear = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);
  useEffect(() => clear, [clear]);
  return {
    onPointerDown: () => {
      if (disabled) return;
      heldRef.current = false;
      clear();
      timerRef.current = window.setTimeout(() => {
        heldRef.current = true;
        onHold();
      }, delay);
    },
    onPointerUp: () => {
      if (disabled) return;
      clear();
      if (heldRef.current) {
        heldRef.current = false;
        return;
      }
      onTap();
    },
    onPointerLeave: () => {
      clear();
      heldRef.current = false;
    },
    onPointerCancel: () => {
      clear();
      heldRef.current = false;
    },
    onContextMenu: (event: { preventDefault: () => void }) => event.preventDefault(),
  };
}

function bearingDeg(lat1: number, lon1: number, lat2: number, lon2: number) {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const phi1 = toRad(lat1);
  const phi2 = toRad(lat2);
  const dLon = toRad(lon2 - lon1);
  const y = Math.sin(dLon) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLon);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

function usePlaneDirection(
  planeLat: number | null,
  planeLon: number | null,
  mockMode: boolean,
): PlaneDirection {
  const [direction, setDirection] = useState<PlaneDirection>({
    available: mockMode,
    aligned: false,
    heading: 64,
    relative: 11,
  });

  useEffect(() => {
    if (mockMode) {
      let frame = 0;
      const start = performance.now();
      const tick = (now: number) => {
        const elapsed = (now - start) / 1000;
        const heading = (68 + Math.sin(elapsed * 0.45) * 10 + 360) % 360;
        const relative = Math.sin(elapsed * 0.45) * 12;
        setDirection({
          available: true,
          aligned: Math.abs(relative) <= PLANE_DIRECTION_ALIGNED_DEG,
          heading,
          relative,
        });
        frame = window.requestAnimationFrame(tick);
      };
      frame = window.requestAnimationFrame(tick);
      return () => window.cancelAnimationFrame(frame);
    }

    if (typeof window === "undefined") return undefined;
    const userRef = { current: null as { lat: number; lon: number } | null };
    const headingRef = { current: null as number | null };

    const recompute = () => {
      const user = userRef.current;
      const heading = headingRef.current;
      if (
        !user ||
        heading == null ||
        planeLat == null ||
        planeLon == null ||
        !Number.isFinite(planeLat) ||
        !Number.isFinite(planeLon)
      ) {
        setDirection((prev) =>
          prev.available ? { ...prev, available: false } : prev,
        );
        return;
      }
      const bearing = bearingDeg(user.lat, user.lon, planeLat, planeLon);
      const relative = ((bearing - heading + 540) % 360) - 180;
      const aligned = Math.abs(relative) <= PLANE_DIRECTION_ALIGNED_DEG;
      setDirection((prev) =>
        prev.available &&
        prev.aligned === aligned &&
        Math.abs(prev.heading - heading) < 0.5 &&
        Math.abs(prev.relative - relative) < 0.5
          ? prev
          : { available: true, aligned, heading, relative },
      );
    };

    const onOrientation = (event: DeviceOrientationEvent) => {
      const compass = (event as { webkitCompassHeading?: number }).webkitCompassHeading;
      const heading =
        typeof compass === "number"
          ? compass
          : typeof event.alpha === "number"
            ? (360 - event.alpha) % 360
            : null;
      if (heading != null) {
        headingRef.current = heading;
        recompute();
      }
    };
    const addOrientation = () =>
      window.addEventListener("deviceorientation", onOrientation, true);

    const orientationApi = window.DeviceOrientationEvent as
      | (typeof DeviceOrientationEvent & {
          requestPermission?: () => Promise<string>;
        })
      | undefined;
    if (orientationApi && typeof orientationApi.requestPermission === "function") {
      orientationApi
        .requestPermission()
        .then((result) => {
          if (result === "granted") addOrientation();
        })
        .catch(() => undefined);
    } else {
      addOrientation();
    }

    let watchId: number | null = null;
    if (navigator.geolocation?.watchPosition) {
      watchId = navigator.geolocation.watchPosition(
        (position) => {
          userRef.current = {
            lat: position.coords.latitude,
            lon: position.coords.longitude,
          };
          recompute();
        },
        () => undefined,
        { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 },
      );
    }

    return () => {
      window.removeEventListener("deviceorientation", onOrientation, true);
      if (watchId != null) navigator.geolocation.clearWatch(watchId);
    };
  }, [mockMode, planeLat, planeLon]);

  return direction;
}

// Animated twilight-sky mock viewfinder for desktop & iOS Simulator debugging.
function MockCameraFeed({
  canvasRef,
  zoom,
  lensId,
}: {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  zoom: number;
  lensId: string;
}) {
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    let raf = 0;
    const start = performance.now();

    const render = (now: number) => {
      const parent = canvas.parentElement;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = parent?.clientWidth || window.innerWidth;
      const h = parent?.clientHeight || window.innerHeight;
      const targetW = Math.max(2, Math.round(w * dpr));
      const targetH = Math.max(2, Math.round(h * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const t = (now - start) / 1000;
      const teleBoost = lensId === "mock-tele" ? 1.55 : 1;
      const scale = Math.max(1, zoom) * teleBoost;

      // Golden-hour aviation sky gradient
      const sky = ctx.createLinearGradient(0, 0, 0, targetH);
      sky.addColorStop(0, "#1c2d49");
      sky.addColorStop(0.42, "#3f6088");
      sky.addColorStop(0.72, "#9f877b");
      sky.addColorStop(0.9, "#d99e6c");
      sky.addColorStop(1, "#2a2730");
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, targetW, targetH);

      // Soft sun glow near horizon
      const sunX = targetW * 0.72;
      const sunY = targetH * 0.76;
      const sun = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, targetW * 0.45);
      sun.addColorStop(0, "rgba(255, 224, 166, 0.55)");
      sun.addColorStop(0.45, "rgba(244, 173, 108, 0.22)");
      sun.addColorStop(1, "rgba(244, 173, 108, 0)");
      ctx.fillStyle = sun;
      ctx.fillRect(0, 0, targetW, targetH);

      // Drifting cloud bands
      ctx.save();
      ctx.translate(targetW / 2, targetH / 2);
      ctx.scale(scale, scale);
      ctx.translate(-targetW / 2, -targetH / 2);

      for (let i = 0; i < 4; i += 1) {
        const drift = ((t * (12 + i * 5) + i * 240) % (targetW + 400)) - 200;
        const cy = targetH * (0.28 + i * 0.12);
        const cg = ctx.createRadialGradient(drift, cy, 10, drift, cy, targetW * 0.24);
        cg.addColorStop(0, "rgba(255, 240, 226, 0.2)");
        cg.addColorStop(1, "rgba(255, 240, 226, 0)");
        ctx.fillStyle = cg;
        ctx.fillRect(0, cy - targetH * 0.14, targetW, targetH * 0.28);
      }

      // Approaching airliner silhouette + contrail + subtle landing lights
      const px = targetW * (0.5 + Math.sin(t * 0.35) * 0.08);
      const py = targetH * (0.47 + Math.cos(t * 0.45) * 0.02);
      const planeSize = Math.min(targetW, targetH) * 0.085;

      // Subtle contrail
      const trail = ctx.createLinearGradient(px - planeSize * 4.5, py + planeSize * 0.35, px, py);
      trail.addColorStop(0, "rgba(255, 255, 255, 0)");
      trail.addColorStop(1, "rgba(255, 245, 235, 0.34)");
      ctx.strokeStyle = trail;
      ctx.lineWidth = Math.max(2, planeSize * 0.07);
      ctx.beginPath();
      ctx.moveTo(px - planeSize * 4.5, py + planeSize * 0.35);
      ctx.lineTo(px - planeSize * 0.4, py + planeSize * 0.04);
      ctx.stroke();

      // Airliner body
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(-0.08);
      ctx.fillStyle = "rgba(24, 28, 36, 0.9)";
      // Fuselage
      ctx.beginPath();
      ctx.ellipse(0, 0, planeSize * 0.95, planeSize * 0.11, 0, 0, Math.PI * 2);
      ctx.fill();
      // Swept wings
      ctx.beginPath();
      ctx.moveTo(planeSize * 0.18, 0);
      ctx.lineTo(-planeSize * 0.34, -planeSize * 0.52);
      ctx.lineTo(-planeSize * 0.5, -planeSize * 0.48);
      ctx.lineTo(-planeSize * 0.14, 0);
      ctx.lineTo(-planeSize * 0.48, planeSize * 0.46);
      ctx.lineTo(-planeSize * 0.3, planeSize * 0.5);
      ctx.closePath();
      ctx.fill();
      // Tail fin
      ctx.beginPath();
      ctx.moveTo(-planeSize * 0.65, -planeSize * 0.04);
      ctx.lineTo(-planeSize * 0.96, -planeSize * 0.34);
      ctx.lineTo(-planeSize * 0.84, -planeSize * 0.02);
      ctx.closePath();
      ctx.fill();
      // Warm landing light glint
      const glint = ctx.createRadialGradient(planeSize * 0.22, planeSize * 0.04, 0, planeSize * 0.22, planeSize * 0.04, planeSize * 0.36);
      glint.addColorStop(0, "rgba(255, 250, 224, 0.92)");
      glint.addColorStop(1, "rgba(255, 250, 224, 0)");
      ctx.fillStyle = glint;
      ctx.beginPath();
      ctx.arc(planeSize * 0.22, planeSize * 0.04, planeSize * 0.36, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Distant dark horizon ridge
      ctx.fillStyle = "rgba(18, 20, 28, 0.88)";
      ctx.beginPath();
      ctx.moveTo(0, targetH);
      ctx.lineTo(0, targetH * 0.88);
      ctx.quadraticCurveTo(targetW * 0.35, targetH * 0.84, targetW * 0.65, targetH * 0.87);
      ctx.quadraticCurveTo(targetW * 0.85, targetH * 0.89, targetW, targetH * 0.85);
      ctx.lineTo(targetW, targetH);
      ctx.closePath();
      ctx.fill();

      ctx.restore();

      // Subtle Apple Camera focus brackets in center
      const box = Math.min(targetW, targetH) * 0.16;
      const bx = (targetW - box) / 2;
      const by = (targetH - box) / 2 - targetH * 0.03;
      const arm = box * 0.18;
      ctx.strokeStyle = "rgba(255, 214, 10, 0.58)";
      ctx.lineWidth = Math.max(1.5, dpr * 1.2);
      ctx.beginPath();
      ctx.moveTo(bx, by + arm); ctx.lineTo(bx, by); ctx.lineTo(bx + arm, by);
      ctx.moveTo(bx + box - arm, by); ctx.lineTo(bx + box, by); ctx.lineTo(bx + box, by + arm);
      ctx.moveTo(bx, by + box - arm); ctx.lineTo(bx, by + box); ctx.lineTo(bx + arm, by + box);
      ctx.moveTo(bx + box - arm, by + box); ctx.lineTo(bx + box, by + box); ctx.lineTo(bx + box, by + box - arm);
      ctx.stroke();

      raf = window.requestAnimationFrame(render);
    };

    raf = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(raf);
  }, [canvasRef, lensId, zoom]);

  return (
    <canvas
      ref={canvasRef}
      aria-label="Mock camera viewfinder"
      className="media-photo-color absolute inset-0 h-full w-full object-cover"
    />
  );
}

function PlaneHunterCompass({ direction }: { direction: PlaneDirection }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    const parent = canvas?.parentElement;
    if (!canvas || !parent) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const w = parent.clientWidth;
    const h = parent.clientHeight;
    if (w <= 0 || h <= 0) return;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    const cx = W / 2;
    const font = (px: number, weight = 500) => `${weight} ${px}px ${TPL_FONT}`;
    ctx.clearRect(0, 0, W, H);

    if (!direction.available) return;

    const SPAN = 55;
    const pxPerDeg = W / 2 / SPAN;
    const heading = direction.heading;
    const baseline = H * 0.84;

    ctx.textAlign = "center";
    const startDeg = Math.ceil((heading - SPAN) / 2) * 2;
    for (let d = startDeg; d <= heading + SPAN; d += 2) {
      const norm = ((d % 360) + 360) % 360;
      const x = cx + (d - heading) * pxPerDeg;
      const edgeFade = Math.max(0, 1 - Math.abs(x - cx) / (W * 0.48));
      const major = norm % 30 === 0;
      const cardinal = norm % 90 === 0;
      const tickH = major ? H * 0.16 : H * 0.075;
      ctx.strokeStyle = major
        ? `rgba(255,255,255,${(0.74 * edgeFade).toFixed(2)})`
        : `rgba(255,255,255,${(0.28 * edgeFade).toFixed(2)})`;
      ctx.lineWidth = Math.max(1, dpr);
      ctx.beginPath();
      ctx.moveTo(x, baseline);
      ctx.lineTo(x, baseline - tickH);
      ctx.stroke();
      if (major) {
        const label = cardinal ? ["N", "E", "S", "W"][norm / 90] : String(norm);
        ctx.fillStyle = cardinal
          ? `rgba(255,255,255,${(0.95 * edgeFade).toFixed(2)})`
          : `rgba(255,255,255,${(0.56 * edgeFade).toFixed(2)})`;
        ctx.font = font(cardinal ? H * 0.19 : H * 0.14, cardinal ? 700 : 500);
        ctx.textBaseline = "alphabetic";
        ctx.fillText(label, x, baseline - tickH - H * 0.05);
      }
    }

    // Center camera pointer
    ctx.fillStyle = "rgba(255,255,255,0.68)";
    ctx.beginPath();
    ctx.moveTo(cx, baseline + H * 0.03);
    ctx.lineTo(cx - H * 0.055, baseline + H * 0.14);
    ctx.lineTo(cx + H * 0.055, baseline + H * 0.14);
    ctx.closePath();
    ctx.fill();

    // Aircraft target marker
    const clamped = Math.abs(direction.relative) > SPAN;
    const mx = Math.max(
      H * 0.18,
      Math.min(W - H * 0.18, cx + direction.relative * pxPerDeg),
    );
    const my = H * 0.44;
    ctx.strokeStyle = TPL_YELLOW;
    ctx.lineWidth = Math.max(2, dpr * 1.3);
    ctx.beginPath();
    ctx.moveTo(mx, my + H * 0.11);
    ctx.lineTo(mx, baseline - H * 0.02);
    ctx.stroke();
    ctx.fillStyle = TPL_YELLOW;
    ctx.beginPath();
    ctx.arc(mx, my, H * 0.13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#111113";
    ctx.font = font(H * 0.145, 700);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("✈", mx, my + H * 0.005);

    const angle = Math.round(Math.abs(direction.relative));
    const label = direction.aligned
      ? "AHEAD"
      : `${direction.relative > 0 ? "R" : "L"} ${angle}°${clamped ? " ›" : ""}`;
    ctx.fillStyle = TPL_YELLOW;
    ctx.font = font(H * 0.165, 700);
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(label, cx, H * 0.21);
  }, [direction]);

  return <canvas ref={canvasRef} aria-hidden="true" className="h-full w-full" />;
}

function PlaneHunterLiveTemplate({
  template,
  labels,
  templateRotation,
}: {
  template: PlaneHunterTemplate;
  labels: AircraftLabels;
  templateRotation: TemplateRotation;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    const parent = canvas?.parentElement;
    if (!canvas || !parent) return undefined;
    let raf = 0;
    const draw = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const w = parent.clientWidth;
      const h = parent.clientHeight;
      if (w <= 0 || h <= 0) return;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (template === "none") return;
      drawTemplate(ctx, template, labels, canvas.width, canvas.height, templateRotation);
    };
    void ensureTemplateFonts().then(draw);
    draw();
    const observer = new ResizeObserver(() => {
      window.cancelAnimationFrame(raf);
      raf = window.requestAnimationFrame(draw);
    });
    observer.observe(parent);
    return () => {
      observer.disconnect();
      window.cancelAnimationFrame(raf);
    };
  }, [template, labels, templateRotation]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  );
}

// Floating Apple Liquid Glass header pill + circular close button.
function PlaneHunterFloatingHeader({
  labels,
  mockMode,
  onClose,
  t,
}: {
  labels: AircraftLabels;
  mockMode: boolean;
  onClose: () => void;
  t: PlaneHunterTranslator;
}) {
  const subtitle = [labels.type, labels.route].filter(Boolean).join(" · ");
  return (
    <div className="pointer-events-none absolute inset-x-0 top-[max(12px,calc(env(safe-area-inset-top)+12px))] z-30 flex items-center justify-between gap-2 px-3.5">
      <div className="plane-hunter-glass-pill pointer-events-auto inline-flex h-10 min-w-0 max-w-[calc(100%-52px)] items-center gap-2 rounded-full px-3.5">
        <Plane aria-hidden="true" className="size-3.5 shrink-0 text-white/85" />
        <span className="truncate font-mono text-[13px] font-[700] tracking-[0.02em] text-white">
          {labels.callsign}
        </span>
        {subtitle && (
          <>
            <span aria-hidden="true" className="text-white/35">·</span>
            <span className="truncate text-[12px] font-[500] text-white/75">
              {subtitle}
            </span>
          </>
        )}
        {mockMode && (
          <span className="ml-0.5 rounded-full bg-[#ffd60a]/20 px-1.5 py-0.5 text-[9px] font-[700] uppercase tracking-[0.06em] text-[#ffd60a]">
            MOCK
          </span>
        )}
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label={t("planeHunter.closeStudio")}
        className="plane-hunter-glass-circle pointer-events-auto inline-flex size-10 shrink-0 items-center justify-center rounded-full text-white transition active:scale-95"
      >
        <X aria-hidden="true" className="size-[18px]" strokeWidth={2.2} />
      </button>
    </div>
  );
}

const GLASS_TOOL_BTN =
  "inline-flex h-9 min-w-9 shrink-0 select-none items-center justify-center rounded-full px-2.5 text-[12px] font-[600] text-white/85 transition hover:bg-white/12 active:scale-95 disabled:cursor-not-allowed disabled:opacity-35 disabled:active:scale-100";

function PlaneHunterControlDock({
  zoom,
  zoomRange,
  cameraDevices,
  selectedCameraDeviceId,
  cameraReady,
  template,
  templateRotation,
  onSelectTemplate,
  onRotateTemplate,
  onZoomChange,
  onZoomCycle,
  onCameraDeviceSelect,
  onCameraCycle,
  onCapture,
  onStartCamera,
  onChooseLibrary,
  t,
}: {
  zoom: number;
  zoomRange: CameraZoomRange;
  cameraDevices: CameraDeviceOption[];
  selectedCameraDeviceId: string;
  cameraReady: boolean;
  template: PlaneHunterTemplate;
  templateRotation: TemplateRotation;
  onSelectTemplate: (next: PlaneHunterTemplate) => void;
  onRotateTemplate: () => void;
  onZoomChange: (nextZoom: number) => void;
  onZoomCycle: () => void;
  onCameraDeviceSelect: (deviceId: string) => void;
  onCameraCycle: () => void;
  onCapture: () => void;
  onStartCamera: () => void;
  onChooseLibrary: () => void;
  t: PlaneHunterTranslator;
}) {
  const [activeSheet, setActiveSheet] = useState<"camera" | "zoom" | "info" | null>(null);
  const stops = getCameraZoomStops(zoomRange);
  const canSwitchCamera = cameraDevices.length > 1;
  const canZoom = zoomRange.supported && zoomRange.max > zoomRange.min;

  const switchGesture = useLongPress({
    onTap: onCameraCycle,
    onHold: () => setActiveSheet("camera"),
    disabled: !canSwitchCamera,
  });
  const zoomGesture = useLongPress({
    onTap: onZoomCycle,
    onHold: () => setActiveSheet("zoom"),
    disabled: !canZoom,
  });

  useEffect(() => {
    if (!canSwitchCamera && activeSheet === "camera") setActiveSheet(null);
  }, [activeSheet, canSwitchCamera]);

  const sheetPosition =
    "absolute inset-x-3 bottom-[calc(100%+14px)] z-30 mx-auto max-w-[340px] landscape:inset-x-auto landscape:bottom-auto landscape:right-[calc(100%+12px)] landscape:top-1/2 landscape:w-[272px] landscape:-translate-y-1/2";

  return (
    <div className="plane-hunter-dock pointer-events-auto relative flex flex-col items-center gap-4 px-5 pb-[max(18px,env(safe-area-inset-bottom))] pt-5 landscape:h-full landscape:justify-center landscape:gap-3 landscape:px-3 landscape:pb-3 landscape:pr-[max(14px,env(safe-area-inset-right))] landscape:pt-[60px]">
      {/* Compact Liquid Glass Tool Capsule */}
      <div className="plane-hunter-glass-pill inline-flex items-center gap-1 rounded-full p-1 landscape:flex-col">
        <button
          type="button"
          onClick={() => {
            const index = TEMPLATES.indexOf(template);
            onSelectTemplate(TEMPLATES[(index + 1) % TEMPLATES.length]);
          }}
          aria-label={t(`planeHunter.templates.${template}`)}
          title={t(`planeHunter.templates.${template}`)}
          className={cn(
            GLASS_TOOL_BTN,
            "px-3",
            template !== "none" && "bg-white/18 text-white",
          )}
        >
          {t(`planeHunter.templateUnits.${template}`)}
        </button>
        <button
          type="button"
          disabled={template === "none"}
          onClick={onRotateTemplate}
          aria-label={t("planeHunter.rotateTemplate")}
          title={t("planeHunter.rotateTemplate")}
          className={cn(GLASS_TOOL_BTN, "size-9 px-0 landscape:hidden")}
        >
          <RotateCcw
            aria-hidden="true"
            className="size-4 transition-transform"
            style={{ transform: `rotate(${templateRotation}deg)` }}
          />
        </button>
        <button
          type="button"
          disabled={!canZoom}
          {...zoomGesture}
          aria-haspopup="menu"
          aria-expanded={activeSheet === "zoom"}
          aria-label={t("planeHunter.zoomLabel", { value: formatCameraZoom(zoom) })}
          title={t("planeHunter.zoomLabel", { value: formatCameraZoom(zoom) })}
          className={cn(
            GLASS_TOOL_BTN,
            "font-mono tabular-nums",
            canZoom && zoom > 1.05 && "text-[#ffd60a]",
          )}
        >
          {formatCameraZoom(zoom)}
        </button>
        <button
          type="button"
          onClick={() => setActiveSheet((s) => (s === "info" ? null : "info"))}
          aria-haspopup="menu"
          aria-expanded={activeSheet === "info"}
          aria-label={t("planeHunter.zoomInfoTitle")}
          className={cn(
            GLASS_TOOL_BTN,
            "size-9 px-0",
            activeSheet === "info" && "bg-white/18 text-white",
          )}
        >
          <CircleHelp aria-hidden="true" className="size-4" />
        </button>
      </div>

      {/* Main Capture Row: Library · Shutter · Switch Lens */}
      <div className="grid w-full max-w-[360px] grid-cols-[1fr_auto_1fr] items-center gap-4 landscape:flex landscape:w-auto landscape:flex-col landscape:gap-3">
        <button
          type="button"
          onClick={onChooseLibrary}
          aria-label={t("planeHunter.chooseLibrary")}
          title={t("planeHunter.chooseLibrary")}
          className="plane-hunter-glass-circle inline-flex size-12 items-center justify-center justify-self-start rounded-full text-white transition active:scale-95 landscape:order-2 landscape:size-10"
        >
          <ImageIcon aria-hidden="true" className="size-5 landscape:size-[18px]" />
        </button>
        <button
          type="button"
          onClick={cameraReady ? onCapture : onStartCamera}
          aria-label={
            cameraReady ? t("planeHunter.takePhoto") : t("planeHunter.tryAgain")
          }
          data-ready={cameraReady ? "true" : "false"}
          className="plane-hunter-shutter size-[72px] justify-self-center rounded-full border-[3.5px] border-white bg-transparent transition active:scale-95 landscape:order-1 landscape:size-[60px]"
        />
        <button
          type="button"
          disabled={!canSwitchCamera}
          {...switchGesture}
          aria-haspopup="menu"
          aria-expanded={activeSheet === "camera"}
          aria-label={
            canSwitchCamera
              ? t("planeHunter.switchCamera")
              : t("planeHunter.switchCameraSingle")
          }
          title={
            canSwitchCamera
              ? t("planeHunter.switchCamera")
              : t("planeHunter.switchCameraSingle")
          }
          className="plane-hunter-glass-circle inline-flex size-12 items-center justify-center justify-self-end rounded-full text-white transition active:scale-95 disabled:opacity-35 disabled:active:scale-100 landscape:order-3 landscape:size-10"
        >
          <SwitchCamera aria-hidden="true" className="size-5 landscape:size-[18px]" />
        </button>
      </div>

      {activeSheet && (
        <>
          <button
            type="button"
            tabIndex={-1}
            aria-label={t("planeHunter.dismiss")}
            onClick={() => setActiveSheet(null)}
            className="fixed inset-0 z-10 cursor-default bg-transparent"
          />
          <div
            role="menu"
            className={cn(sheetPosition, "plane-hunter-glass-sheet rounded-[24px] p-3")}
          >
            {activeSheet === "camera" && canSwitchCamera && (
              <>
                <div className="px-2 pb-2 text-[11px] font-[600] uppercase tracking-[0.08em] text-white/50">
                  {t("planeHunter.chooseCamera")}
                </div>
                <div className="max-h-[200px] space-y-1 overflow-y-auto">
                  {cameraDevices.map((device) => {
                    const selected = device.deviceId === selectedCameraDeviceId;
                    return (
                      <button
                        key={device.deviceId}
                        type="button"
                        role="menuitemradio"
                        aria-checked={selected}
                        onClick={() => {
                          setActiveSheet(null);
                          onCameraDeviceSelect(device.deviceId);
                        }}
                        className={cn(
                          "flex min-h-10 w-full items-center gap-2 rounded-[14px] px-3 text-left text-[13px] font-[500] transition",
                          selected
                            ? "bg-white text-[#111113]"
                            : "text-white/90 hover:bg-white/10",
                        )}
                      >
                        <span className="min-w-0 flex-1 truncate">
                          {device.label ||
                            t("planeHunter.cameraOption", { number: device.index })}
                        </span>
                        {selected && <Check aria-hidden="true" className="size-4 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            {activeSheet === "zoom" && canZoom && (
              <>
                <div className="mb-2.5 flex items-center gap-2 px-1">
                  <ZoomIn aria-hidden="true" className="size-4 text-white/75" />
                  <span className="text-[11px] font-[600] uppercase tracking-[0.08em] text-white/60">
                    {t("planeHunter.zoomLabel", { value: formatCameraZoom(zoom) })}
                  </span>
                </div>
                <div className="flex gap-1 rounded-full bg-white/10 p-1">
                  {stops.map((stop) => {
                    const active = Math.abs(zoom - stop) < Math.max(zoomRange.step, 0.1);
                    return (
                      <button
                        key={stop}
                        type="button"
                        onClick={() => onZoomChange(stop)}
                        className={cn(
                          "min-h-9 flex-1 rounded-full font-mono text-[13px] font-[600] transition",
                          active
                            ? "bg-white text-[#111113]"
                            : "text-white/75 hover:text-white",
                        )}
                      >
                        {formatCameraZoom(stop)}
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            {activeSheet === "info" && (
              <>
                <div className="mb-1.5 flex items-center gap-2">
                  <CircleHelp aria-hidden="true" className="size-4 text-white/80" />
                  <span className="text-[11px] font-[600] uppercase tracking-[0.08em] text-white/60">
                    {t("planeHunter.zoomInfoTitle")}
                  </span>
                </div>
                <p className="text-[12.5px] font-[400] leading-relaxed text-white/80">
                  {t("planeHunter.zoomInfoBody")}
                </p>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function PlaneHunterReviewView({
  image,
  labels,
  mockMode,
  template,
  templateRotation,
  onSelectTemplate,
  onRotateTemplate,
  onRetake,
  onShare,
  onClose,
  t,
}: {
  image: string;
  labels: AircraftLabels;
  mockMode: boolean;
  template: PlaneHunterTemplate;
  templateRotation: TemplateRotation;
  onSelectTemplate: (next: PlaneHunterTemplate) => void;
  onRotateTemplate: () => void;
  onRetake: () => void;
  onShare: () => void;
  onClose: () => void;
  t: PlaneHunterTranslator;
}) {
  return (
    <div className="absolute inset-0 flex flex-col overflow-hidden bg-black landscape:flex-row">
      <PlaneHunterFloatingHeader
        labels={labels}
        mockMode={mockMode}
        onClose={onClose}
        t={t}
      />
      <div className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
        <img
          src={image}
          alt=""
          className="media-photo-color block h-full w-full object-contain"
          draggable="false"
        />
      </div>
      <div className="plane-hunter-dock flex flex-none items-center justify-center gap-2.5 px-4 pb-[max(18px,env(safe-area-inset-bottom))] pt-3 landscape:h-full landscape:flex-col landscape:justify-center landscape:px-3.5 landscape:pb-4 landscape:pr-[max(14px,env(safe-area-inset-right))]">
        <div className="plane-hunter-glass-pill inline-flex items-center gap-1 rounded-full p-1 landscape:flex-col">
          <button
            type="button"
            onClick={() => {
              const index = TEMPLATES.indexOf(template);
              onSelectTemplate(TEMPLATES[(index + 1) % TEMPLATES.length]);
            }}
            aria-label={t(`planeHunter.templates.${template}`)}
            title={t(`planeHunter.templates.${template}`)}
            className={cn(
              GLASS_TOOL_BTN,
              "h-10 px-3.5 text-[13px]",
              template !== "none" && "bg-white/18 text-white",
            )}
          >
            {t(`planeHunter.templateUnits.${template}`)}
          </button>
          <button
            type="button"
            disabled={template === "none"}
            onClick={onRotateTemplate}
            aria-label={t("planeHunter.rotateTemplate")}
            title={t("planeHunter.rotateTemplate")}
            className={cn(GLASS_TOOL_BTN, "size-10 px-0")}
          >
            <RotateCcw
              aria-hidden="true"
              className="size-4 transition-transform"
              style={{ transform: `rotate(${templateRotation}deg)` }}
            />
          </button>
          <button
            type="button"
            onClick={onRetake}
            className={cn(GLASS_TOOL_BTN, "h-10 gap-1.5 px-3.5 text-[13px]")}
          >
            <RotateCcw aria-hidden="true" className="size-4" />
            <span>{t("planeHunter.retake")}</span>
          </button>
        </div>
        <button
          type="button"
          onClick={onShare}
          className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-white px-6 text-[14px] font-[600] text-[#111113] shadow-[0_8px_24px_rgba(0,0,0,0.38)] transition hover:bg-white/92 active:scale-95"
        >
          <Share2 aria-hidden="true" className="size-4" />
          <span>{t("planeHunter.share")}</span>
        </button>
      </div>
    </div>
  );
}

export default function PlaneHunterStudio({
  aircraft,
  open,
  onOpenChange,
}: {
  aircraft?: Record<string, any> | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useI18n();
  const mockMode = useMemo(() => isPlaneHunterMockEnabled(), []);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const mockCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const captureAreaRef = useRef<HTMLDivElement | null>(null);
  const cameraStartAttemptedRef = useRef(false);

  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [cameraZoom, setCameraZoom] = useState(1);
  const [cameraZoomRange, setCameraZoomRange] = useState<CameraZoomRange>(
    mockMode ? MOCK_CAMERA_ZOOM_RANGE : DEFAULT_CAMERA_ZOOM_RANGE,
  );
  const [cameraDevices, setCameraDevices] = useState<CameraDeviceOption[]>(
    mockMode ? MOCK_CAMERA_DEVICES : [],
  );
  const [selectedCameraDeviceId, setSelectedCameraDeviceId] = useState(
    mockMode ? MOCK_CAMERA_DEVICES[0].deviceId : "",
  );
  const [capturedFrame, setCapturedFrame] = useState("");
  const [capturedImage, setCapturedImage] = useState("");
  const [template, setTemplate] = useState<PlaneHunterTemplate>("previewCard");
  const [templateRotation, setTemplateRotation] = useState<TemplateRotation>(0);
  const [status, setStatus] = useState("");
  const [stableAircraft, setStableAircraft] = useState(aircraft);
  const sessionStartedRef = useRef(false);

  const captured = Boolean(capturedFrame);
  const cameraReady = mockMode || Boolean(cameraStream);

  const stopCamera = useCallback(() => {
    setCameraStream((current) => {
      current?.getTracks().forEach((track) => track.stop());
      return null;
    });
    if (!mockMode) {
      setCameraZoom(1);
      setCameraZoomRange(DEFAULT_CAMERA_ZOOM_RANGE);
    }
  }, [mockMode]);

  const refreshCameraDevices = useCallback(async (currentDeviceId = "") => {
    try {
      const devices = await listCameraDeviceOptions();
      setCameraDevices(devices);
      const normalizedCurrent = String(currentDeviceId || "").trim();
      const selected =
        devices.find((device) => device.deviceId === normalizedCurrent)?.deviceId ||
        normalizedCurrent ||
        devices[0]?.deviceId ||
        "";
      setSelectedCameraDeviceId(selected);
    } catch {
      setCameraDevices([]);
      if (currentDeviceId) setSelectedCameraDeviceId(currentDeviceId);
    }
  }, []);

  useEffect(() => {
    if (!open) {
      sessionStartedRef.current = false;
      return;
    }
    setStableAircraft((prev) => {
      if (!sessionStartedRef.current) {
        sessionStartedRef.current = true;
        return aircraft ?? prev;
      }
      return mergeStickyAircraft(prev, aircraft);
    });
  }, [open, aircraft]);

  const labels = useMemo(() => getAircraftLabels(stableAircraft), [stableAircraft]);
  const livePlaneLat = normalizeNumber(aircraft?.lat ?? aircraft?.latitude);
  const livePlaneLon = normalizeNumber(
    aircraft?.lon ?? aircraft?.lng ?? aircraft?.longitude,
  );
  const direction = usePlaneDirection(livePlaneLat, livePlaneLon, mockMode);

  // Re-bake template onto frozen review frame whenever template/rotation changes.
  useEffect(() => {
    if (!capturedFrame) {
      setCapturedImage("");
      return undefined;
    }
    let cancelled = false;
    void (async () => {
      try {
        const image = await loadImage(capturedFrame);
        const canvas = document.createElement("canvas");
        canvas.width = image.naturalWidth || image.width;
        canvas.height = image.naturalHeight || image.height;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
        await ensureTemplateFonts();
        if (template !== "none") {
          drawTemplate(ctx, template, labels, canvas.width, canvas.height, templateRotation);
        }
        if (!cancelled) setCapturedImage(canvas.toDataURL("image/png"));
      } catch {
        if (!cancelled) setCapturedImage(capturedFrame);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [capturedFrame, template, labels, templateRotation]);

  const shareCapturedImage = useCallback(async () => {
    if (!capturedImage) return;
    try {
      const image = await loadImage(capturedImage);
      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth || image.width;
      canvas.height = image.naturalHeight || image.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await canvasToBlob(canvas);
      const file = new File(
        [blob],
        `adsbao-plane-hunter-${labels.callsign.toLowerCase()}.png`,
        { type: blob.type || "image/png" },
      );
      if (
        typeof navigator === "undefined" ||
        typeof navigator.share !== "function" ||
        (typeof navigator.canShare === "function" && !navigator.canShare({ files: [file] }))
      ) {
        setStatus(t("planeHunter.shareUnsupported"));
        return;
      }
      await navigator.share({ files: [file] });
      setStatus(t("planeHunter.shared"));
    } catch (error) {
      if ((error as Error | undefined)?.name === "AbortError") return;
      setStatus(t("planeHunter.saveFailed"));
    }
  }, [capturedImage, labels.callsign, t]);

  const handleFileInput = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = "";
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = String(reader.result || "");
        if (!dataUrl) return;
        setCapturedFrame(dataUrl);
        stopCamera();
      };
      reader.onerror = () => setStatus(t("planeHunter.saveFailed"));
      reader.readAsDataURL(file);
    },
    [stopCamera, t],
  );

  const startSystemCamera = useCallback(
    async (deviceId = "") => {
      if (mockMode) {
        setCapturedFrame("");
        setCapturedImage("");
        setStatus("");
        setCameraZoomRange(MOCK_CAMERA_ZOOM_RANGE);
        setCameraDevices(MOCK_CAMERA_DEVICES);
        setSelectedCameraDeviceId(deviceId || MOCK_CAMERA_DEVICES[0].deviceId);
        return;
      }
      if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        setStatus(t("planeHunter.cameraUnavailable"));
        return;
      }
      try {
        stopCamera();
        setCapturedFrame("");
        setCapturedImage("");
        setStatus("");
        const normalizedDeviceId = String(deviceId || "").trim();
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: normalizedDeviceId
            ? { deviceId: { exact: normalizedDeviceId }, width: { ideal: 1920 }, height: { ideal: 1080 } }
            : { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        });
        const track = getPrimaryVideoTrack(stream);
        const range = resolveSystemCameraZoomRange(track);
        const activeDeviceId = String(
          track?.getSettings?.().deviceId || normalizedDeviceId || "",
        ).trim();
        const settingsZoom = Number(track?.getSettings?.().zoom);
        const initialZoom = clampCameraZoom(
          Number.isFinite(settingsZoom) ? settingsZoom : range.min,
          range,
        );
        setCameraStream(stream);
        setCameraZoomRange(range);
        setCameraZoom(initialZoom);
        setSelectedCameraDeviceId(activeDeviceId);
        void refreshCameraDevices(activeDeviceId);
        if (range.supported) {
          void applySystemCameraZoom(stream, initialZoom, range).catch(() => {
            setStatus(t("planeHunter.cameraZoomUnsupported"));
          });
        }
      } catch (error) {
        setStatus(
          (error as Error | undefined)?.name === "NotAllowedError"
            ? t("planeHunter.cameraPermissionDenied")
            : t("planeHunter.cameraUnavailable"),
        );
      }
    },
    [mockMode, refreshCameraDevices, stopCamera, t],
  );

  useEffect(() => {
    if (!open) {
      cameraStartAttemptedRef.current = false;
      return;
    }
    if (captured || cameraStream || cameraStartAttemptedRef.current) return;
    cameraStartAttemptedRef.current = true;
    void startSystemCamera();
  }, [cameraStream, captured, open, startSystemCamera]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !cameraStream) return undefined;
    video.srcObject = cameraStream;
    void video.play().catch(() => setStatus(t("planeHunter.cameraUnavailable")));
    return () => {
      if (video.srcObject === cameraStream) video.srcObject = null;
    };
  }, [cameraStream, t]);

  const handleCameraZoomChange = useCallback(
    (nextZoom: number) => {
      const clampedZoom = clampCameraZoom(nextZoom, cameraZoomRange);
      setCameraZoom(clampedZoom);
      if (mockMode) return;
      void applySystemCameraZoom(cameraStream, clampedZoom, cameraZoomRange).catch(() => {
        setStatus(t("planeHunter.cameraZoomUnsupported"));
      });
    },
    [cameraStream, cameraZoomRange, mockMode, t],
  );

  const switchableCameraDevices = useMemo(
    () => selectSwitchableCameras(cameraDevices),
    [cameraDevices],
  );

  const handleCameraDeviceSelect = useCallback(
    (deviceId: string) => {
      const nextId = String(deviceId || "").trim();
      if (!nextId || nextId === selectedCameraDeviceId) return;
      if (mockMode) {
        setSelectedCameraDeviceId(nextId);
        return;
      }
      void startSystemCamera(nextId);
    },
    [mockMode, selectedCameraDeviceId, startSystemCamera],
  );

  const handleCameraDeviceCycle = useCallback(() => {
    if (switchableCameraDevices.length <= 1) return;
    const currentIndex = switchableCameraDevices.findIndex(
      (device) => device.deviceId === selectedCameraDeviceId,
    );
    const next =
      switchableCameraDevices[(currentIndex + 1) % switchableCameraDevices.length] ??
      switchableCameraDevices[0];
    if (next) handleCameraDeviceSelect(next.deviceId);
  }, [switchableCameraDevices, selectedCameraDeviceId, handleCameraDeviceSelect]);

  const handleZoomCycle = useCallback(() => {
    const stops = getCameraZoomStops(cameraZoomRange);
    if (stops.length <= 1) return;
    const currentIndex = stops.findIndex(
      (stop) => Math.abs(stop - cameraZoom) < Math.max(cameraZoomRange.step, 0.1),
    );
    handleCameraZoomChange(stops[(currentIndex + 1) % stops.length] ?? stops[0]);
  }, [cameraZoom, cameraZoomRange, handleCameraZoomChange]);

  const captureToReview = useCallback(() => {
    const area = captureAreaRef.current;
    if (!area) return;
    const source: HTMLVideoElement | HTMLCanvasElement | null = mockMode
      ? mockCanvasRef.current
      : videoRef.current;
    const sw =
      source instanceof HTMLVideoElement ? source.videoWidth : source?.width || 0;
    const sh =
      source instanceof HTMLVideoElement ? source.videoHeight : source?.height || 0;
    if (!source || sw <= 0 || sh <= 0) {
      setStatus(t("planeHunter.cameraUnavailable"));
      return;
    }
    try {
      const rect = area.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const cw = Math.max(2, Math.round((rect.width || sw) * dpr));
      const ch = Math.max(2, Math.round((rect.height || sh) * dpr));
      const canvas = document.createElement("canvas");
      canvas.width = cw;
      canvas.height = ch;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const scale = Math.max(cw / sw, ch / sh);
      const dw = sw * scale;
      const dh = sh * scale;
      ctx.drawImage(source, (cw - dw) / 2, (ch - dh) / 2, dw, dh);
      setCapturedFrame(canvas.toDataURL("image/png"));
      stopCamera();
    } catch {
      setStatus(t("planeHunter.saveFailed"));
    }
  }, [mockMode, stopCamera, t]);

  const close = useCallback(() => {
    cameraStartAttemptedRef.current = false;
    stopCamera();
    setCapturedFrame("");
    setCapturedImage("");
    setStatus("");
    onOpenChange(false);
  }, [onOpenChange, stopCamera]);

  useEffect(() => {
    if (!open) stopCamera();
    return () => stopCamera();
  }, [open, stopCamera]);

  useEffect(() => {
    if (!open) return undefined;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [close, open]);

  useEffect(() => {
    if (!status) return undefined;
    const timeout = window.setTimeout(() => setStatus(""), 2800);
    return () => window.clearTimeout(timeout);
  }, [status]);

  const retake = useCallback(() => {
    cameraStartAttemptedRef.current = false;
    setCapturedFrame("");
    setCapturedImage("");
    setStatus("");
  }, []);

  const rotateTemplate = useCallback(() => {
    setTemplateRotation((current) => {
      const nextIndex = (TEMPLATE_ROTATIONS.indexOf(current) + 1) % TEMPLATE_ROTATIONS.length;
      return TEMPLATE_ROTATIONS[nextIndex] as TemplateRotation;
    });
  }, []);

  if (!open) return null;

  return (
    <div
      className="plane-hunter-panel fixed inset-0 z-[10000] bg-black font-sans text-white"
      role="dialog"
      aria-modal="true"
      aria-label={t("planeHunter.title")}
    >
      {captured ? (
        <PlaneHunterReviewView
          image={capturedImage || capturedFrame}
          labels={labels}
          mockMode={mockMode}
          template={template}
          templateRotation={templateRotation}
          onSelectTemplate={setTemplate}
          onRotateTemplate={rotateTemplate}
          onRetake={retake}
          onShare={shareCapturedImage}
          onClose={close}
          t={t}
        />
      ) : (
        <div className="absolute inset-0 overflow-hidden bg-black">
          {mockMode ? (
            <MockCameraFeed
              canvasRef={mockCanvasRef}
              zoom={cameraZoom}
              lensId={selectedCameraDeviceId}
            />
          ) : cameraReady ? (
            <video
              ref={videoRef}
              autoPlay
              muted
              playsInline
              className="media-photo-color absolute inset-0 h-full w-full object-cover"
            />
          ) : (
            <div className="absolute inset-0 grid place-items-center bg-[radial-gradient(circle_at_50%_38%,rgba(255,255,255,0.08)_0,transparent_44%),#000]">
              <span className="plane-hunter-glass-circle inline-flex size-20 items-center justify-center rounded-full text-white/55">
                <Camera aria-hidden="true" className="size-8" />
              </span>
            </div>
          )}

          {/* Top protective scrim + Compass ribbon */}
          <div className="pointer-events-none absolute inset-x-0 top-0 z-10 h-[calc(env(safe-area-inset-top)+156px)] bg-[linear-gradient(180deg,rgba(0,0,0,0.52)_0%,rgba(0,0,0,0.22)_62%,transparent_100%)]" />
          <div className="pointer-events-none absolute inset-x-0 top-[max(64px,calc(env(safe-area-inset-top)+62px))] z-20 h-[72px] px-10 landscape:h-[54px] landscape:px-14">
            <PlaneHunterCompass direction={direction} />
          </div>

          <PlaneHunterFloatingHeader
            labels={labels}
            mockMode={mockMode}
            onClose={close}
            t={t}
          />

          {status && (
            <div className="pointer-events-none absolute inset-x-0 top-[max(138px,calc(env(safe-area-inset-top)+138px))] z-30 flex justify-center px-4">
              <span className="plane-hunter-glass-pill rounded-full px-3.5 py-1.5 text-center text-[12px] font-[500] text-white/95">
                {status}
              </span>
            </div>
          )}

          <div className="pointer-events-none absolute inset-0 flex flex-col landscape:flex-row">
            <div ref={captureAreaRef} className="relative min-h-0 min-w-0 flex-1">
              <PlaneHunterLiveTemplate
                template={template}
                labels={labels}
                templateRotation={templateRotation}
              />
            </div>
            <PlaneHunterControlDock
              template={template}
              templateRotation={templateRotation}
              onSelectTemplate={setTemplate}
              onRotateTemplate={rotateTemplate}
              zoom={cameraZoom}
              zoomRange={cameraZoomRange}
              cameraDevices={switchableCameraDevices}
              selectedCameraDeviceId={selectedCameraDeviceId}
              cameraReady={cameraReady}
              onZoomChange={handleCameraZoomChange}
              onZoomCycle={handleZoomCycle}
              onCameraDeviceSelect={handleCameraDeviceSelect}
              onCameraCycle={handleCameraDeviceCycle}
              onCapture={captureToReview}
              onStartCamera={() => startSystemCamera(selectedCameraDeviceId)}
              onChooseLibrary={() => {
                const input = fileInputRef.current;
                if (!input) return;
                input.removeAttribute("capture");
                input.click();
              }}
              t={t}
            />
          </div>
        </div>
      )}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileInput}
        className="hidden"
        aria-hidden="true"
        tabIndex={-1}
      />
    </div>
  );
}
