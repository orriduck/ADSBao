export type GeolocationPermissionState = "granted" | "prompt" | "denied" | "unknown";

export type MotionPermissionStatus =
  | "unavailable"
  | "ready"
  | "checking"
  | "needed"
  | "denied";

export const MOTION_GRANTED_STORAGE_KEY = "adsbao:motion-permission-granted";
const MOTION_PROBE_TIMEOUT_MS = 1_000;
const GEOLOCATION_QUERY_TIMEOUT_MS = 1_000;

type PermissionRequester = { requestPermission?: () => Promise<string> };

type SensorWindow = {
  DeviceOrientationEvent?: unknown;
  DeviceMotionEvent?: unknown;
  addEventListener?: (type: string, listener: (event: Event) => void) => void;
  removeEventListener?: (type: string, listener: (event: Event) => void) => void;
};

type PermissionsLike = {
  query?: (descriptor: { name: "geolocation" }) => Promise<{ state?: unknown }>;
};

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function shouldStartLocationWithoutAsking(state: GeolocationPermissionState) {
  return state !== "prompt";
}

export function resolveInitialMotionPermissionStatus({
  hasOrientationApi,
  requiresPermission,
  grantedBefore,
}: {
  hasOrientationApi: boolean;
  requiresPermission: boolean;
  grantedBefore: boolean;
}): MotionPermissionStatus {
  if (!hasOrientationApi) return "unavailable";
  if (!requiresPermission) return "ready";
  return grantedBefore ? "checking" : "needed";
}

export function shouldShowMotionEnableButton(status: MotionPermissionStatus) {
  return status === "needed";
}

export function shouldRequestMotionPermission(status: MotionPermissionStatus) {
  return status === "needed" || status === "checking" || status === "denied";
}

export function resolveMotionRequestStatus(results: readonly string[]): MotionPermissionStatus {
  return results.length > 0 && results.every((result) => result === "granted")
    ? "ready"
    : "denied";
}

export function isRealMotionEvent(event: unknown) {
  if (!event || typeof event !== "object") return false;
  const reading = event as Record<string, unknown>;
  if (["alpha", "beta", "gamma", "webkitCompassHeading"].some(
    (key) => typeof reading[key] === "number" && Number.isFinite(reading[key]),
  )) {
    return true;
  }
  const rotation = reading.rotationRate as Record<string, unknown> | null | undefined;
  const acceleration = reading.accelerationIncludingGravity as
    | Record<string, unknown>
    | null
    | undefined;
  return [rotation, acceleration].some(
    (vector) =>
      vector != null &&
      Object.values(vector).some((value) => typeof value === "number" && Number.isFinite(value)),
  );
}

export function motionPermissionRequesters(win: SensorWindow | undefined) {
  if (!win) return [];
  return [win.DeviceOrientationEvent, win.DeviceMotionEvent]
    .map((api) => api as PermissionRequester | undefined)
    .filter(
      (api): api is Required<PermissionRequester> =>
        typeof api?.requestPermission === "function",
    );
}

export function readMotionGrantedFlag(storage: StorageLike | null | undefined) {
  try {
    return storage?.getItem(MOTION_GRANTED_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function writeMotionGrantedFlag(
  storage: StorageLike | null | undefined,
  granted: boolean,
) {
  try {
    if (granted) storage?.setItem(MOTION_GRANTED_STORAGE_KEY, "1");
    else storage?.removeItem(MOTION_GRANTED_STORAGE_KEY);
  } catch {
    // Private mode or a full quota only costs the next launch one tap.
  }
}

export async function queryGeolocationPermission(
  permissions: PermissionsLike | null | undefined,
): Promise<GeolocationPermissionState> {
  if (typeof permissions?.query !== "function") return "unknown";
  try {
    const status = await Promise.race([
      permissions.query({ name: "geolocation" }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), GEOLOCATION_QUERY_TIMEOUT_MS)),
    ]);
    const state = status?.state;
    return state === "granted" || state === "prompt" || state === "denied"
      ? state
      : "unknown";
  } catch {
    return "unknown";
  }
}

export function probeMotionEvents(
  win: SensorWindow,
  timeoutMs = MOTION_PROBE_TIMEOUT_MS,
): Promise<boolean> {
  return new Promise((resolve) => {
    const events = ["deviceorientation", "devicemotion"];
    const finish = (arrived: boolean) => {
      events.forEach((type) => win.removeEventListener?.(type, handleEvent));
      clearTimeout(timer);
      resolve(arrived);
    };
    const handleEvent = (event: Event) => {
      if (isRealMotionEvent(event)) finish(true);
    };
    const timer = setTimeout(() => finish(false), timeoutMs);
    events.forEach((type) => win.addEventListener?.(type, handleEvent));
  });
}
