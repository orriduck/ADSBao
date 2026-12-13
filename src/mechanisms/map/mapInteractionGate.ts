// Coalesces rapid Leaflet zoom/pan bursts (such as continuous trackpad scroll
// or pinch calling setZoomAround(..., { animate: false }), which fires
// movestart+zoomstart+zoomend+moveend on EVERY frame) into a single continuous
// interaction window with a debounced settle signal.

const DEFAULT_SETTLE_DELAY_MS = 140;

type GateListener = {
  onStart?: () => void;
  onSettle?: () => void;
};

type LeafletLikeMap = {
  on?: (events: string, fn: () => void) => unknown;
  off?: (events: string, fn: () => void) => unknown;
};

type MapInteractionGateState = {
  active: boolean;
  settleTimer: ReturnType<typeof setTimeout> | null;
  listeners: Set<GateListener>;
  detach: (() => void) | null;
};

const gates = new WeakMap<object, MapInteractionGateState>();

function ensureGate(map: LeafletLikeMap): MapInteractionGateState {
  const existing = gates.get(map);
  if (existing) return existing;

  const state: MapInteractionGateState = {
    active: false,
    settleTimer: null,
    listeners: new Set(),
    detach: null,
  };

  const clearTimer = () => {
    if (state.settleTimer !== null) {
      clearTimeout(state.settleTimer);
      state.settleTimer = null;
    }
  };

  const markActive = () => {
    clearTimer();
    if (!state.active) {
      state.active = true;
      for (const listener of state.listeners) {
        listener.onStart?.();
      }
    }
  };

  const scheduleSettle = (delayMs = DEFAULT_SETTLE_DELAY_MS) => {
    clearTimer();
    state.settleTimer = setTimeout(() => {
      state.settleTimer = null;
      if (!state.active) return;
      state.active = false;
      for (const listener of state.listeners) {
        listener.onSettle?.();
      }
    }, delayMs);
  };

  const handleStart = () => {
    markActive();
  };

  const handleEnd = () => {
    if (!state.active) {
      markActive();
    }
    scheduleSettle();
  };

  map.on?.("movestart zoomstart", handleStart);
  map.on?.("moveend zoomend", handleEnd);
  state.detach = () => {
    clearTimer();
    map.off?.("movestart zoomstart", handleStart);
    map.off?.("moveend zoomend", handleEnd);
  };

  gates.set(map, state);
  return state;
}

export function isMapInteracting(map: unknown): boolean {
  if (!map || typeof map !== "object") return false;
  return gates.get(map)?.active ?? false;
}

/**
 * Extends the active interaction window during continuous wheel/pinch gestures
 * so listeners never see a spurious settle between consecutive animation frames.
 */
export function notifyMapContinuousInteraction(
  map: unknown,
  settleDelayMs = DEFAULT_SETTLE_DELAY_MS,
): void {
  if (!map || typeof map !== "object") return;
  const state = ensureGate(map as LeafletLikeMap);
  if (state.settleTimer !== null) {
    clearTimeout(state.settleTimer);
    state.settleTimer = null;
  }
  if (!state.active) {
    state.active = true;
    for (const listener of state.listeners) {
      listener.onStart?.();
    }
  }
  state.settleTimer = setTimeout(() => {
    state.settleTimer = null;
    if (!state.active) return;
    state.active = false;
    for (const listener of state.listeners) {
      listener.onSettle?.();
    }
  }, settleDelayMs);
}

export function subscribeMapInteractionGate(
  map: unknown,
  listener: GateListener,
): () => void {
  if (!map || typeof map !== "object") return () => {};
  const state = ensureGate(map as LeafletLikeMap);
  state.listeners.add(listener);
  return () => {
    state.listeners.delete(listener);
    if (state.listeners.size === 0) {
      state.detach?.();
      gates.delete(map);
    }
  };
}
