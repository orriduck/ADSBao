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
import { useI18n } from "@/hooks/useI18n";
import { cn } from "@/lib/utils";
import {
  DEFAULT_CAMERA_ZOOM_RANGE,
  MOCK_CAMERA_DEVICES,
  MOCK_CAMERA_ZOOM_RANGE,
  PLANE_DIRECTION_ALIGNED_DEG,
  TEMPLATES,
  TEMPLATE_ROTATIONS,
  applySystemCameraZoom,
  canvasToBlob,
  clampCameraZoom,
  drawTemplate,
  ensureTemplateFonts,
  formatCameraZoom,
  getAircraftLabels,
  getCameraZoomStops,
  getPrimaryVideoTrack,
  isPlaneHunterMockEnabled,
  listCameraDeviceOptions,
  loadImage,
  mergeStickyAircraft,
  normalizeNumber,
  resolveSystemCameraZoomRange,
  selectSwitchableCameras,
  type AircraftLabels,
  type CameraDeviceOption,
  type CameraZoomRange,
  type PlaneDirection,
  type PlaneHunterTemplate,
  type TemplateRotation,
} from "./planeHunterCanvas";
import { MockCameraFeed } from "./PlaneHunterMockFeed";
import { PlaneHunterCompass, PlaneHunterLiveTemplate } from "./PlaneHunterOverlays";

export { isPlaneHunterMockEnabled };

type PlaneHunterTranslator = ReturnType<typeof useI18n>["t"];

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
  active: boolean,
): PlaneDirection {
  const [direction, setDirection] = useState<PlaneDirection>({
    available: mockMode,
    aligned: false,
    heading: 64,
    relative: 11,
  });
  const planeRef = useRef({ lat: planeLat, lon: planeLon });
  const recomputeRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    planeRef.current = { lat: planeLat, lon: planeLon };
    recomputeRef.current?.();
  }, [planeLat, planeLon]);

  useEffect(() => {
    if (!active) return undefined;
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
      const { lat: planeLat, lon: planeLon } = planeRef.current;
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
    recomputeRef.current = recompute;
    window.addEventListener("deviceorientation", onOrientation, true);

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
      recomputeRef.current = null;
      window.removeEventListener("deviceorientation", onOrientation, true);
      if (watchId != null) navigator.geolocation.clearWatch(watchId);
    };
  }, [active, mockMode]);

  return direction;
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
  const direction = usePlaneDirection(livePlaneLat, livePlaneLon, mockMode, open);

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
