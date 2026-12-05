import { useSyncExternalStore } from "react";
import {
  motionPermissionRequesters,
  probeMotionEvents,
  readMotionGrantedFlag,
  resolveInitialMotionPermissionStatus,
  resolveMotionRequestStatus,
  shouldRequestMotionPermission,
  writeMotionGrantedFlag,
  type MotionPermissionStatus,
} from "@/features/app-shell/device/sensorPermissionModel";

let status: MotionPermissionStatus | null = null;
const listeners = new Set<() => void>();

function browserStorage() {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function setStatus(next: MotionPermissionStatus) {
  if (status === next) return;
  status = next;
  listeners.forEach((listener) => listener());
}

function ensureStatus(): MotionPermissionStatus {
  if (status) return status;
  if (typeof window === "undefined") return "unavailable";
  status = resolveInitialMotionPermissionStatus({
    hasOrientationApi: Boolean(window.DeviceOrientationEvent),
    requiresPermission: motionPermissionRequesters(window).length > 0,
    grantedBefore: readMotionGrantedFlag(browserStorage()),
  });
  if (status === "checking") {
    void probeMotionEvents(window).then((arrived) => {
      if (status === "checking") setStatus(arrived ? "ready" : "needed");
    });
  }
  return status;
}

export function getMotionPermissionStatus() {
  return ensureStatus();
}

// Call this synchronously at the top of a click handler: iOS only shows the
// motion prompt while the user gesture is still active.
export function requestMotionPermission(): Promise<MotionPermissionStatus> {
  const current = ensureStatus();
  if (!shouldRequestMotionPermission(current)) return Promise.resolve(current);
  const requests = motionPermissionRequesters(window).map((api) =>
    api.requestPermission().catch(() => "denied"),
  );
  return Promise.all(requests).then((results) => {
    const next = resolveMotionRequestStatus(results);
    writeMotionGrantedFlag(browserStorage(), next === "ready");
    setStatus(next);
    return next;
  });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useMotionPermissionStatus() {
  return useSyncExternalStore(subscribe, ensureStatus, () => "unavailable" as const);
}

export function resetMotionPermissionStoreForTests() {
  status = null;
  listeners.clear();
}
