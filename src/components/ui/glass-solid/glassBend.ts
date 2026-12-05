const OFF_KEY = "adsbao:glass-bend-off";
const RESUME_DELAY_MS = 250;
const PROBE_FRAMES = 120;
const PROBE_GAP_MS = 30_000;
const SLOW_FRAME_RATIO = 0.05;
const MISSED_60FPS_MS = 17.5;

let resumeTimer = 0;
let probing = false;
let lastProbeAt = -Infinity;

function root() {
  return document.documentElement;
}

function bendIsOff() {
  try {
    return window.sessionStorage.getItem(OFF_KEY) === "1";
  } catch {
    return false;
  }
}

function turnBendOff() {
  try {
    window.sessionStorage.setItem(OFF_KEY, "1");
  } catch {
    // Storage can be unavailable; the attribute still holds for this page.
  }
  root().dataset.glassBend = "off";
}

function lowEndDevice() {
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  return (
    (navigator.hardwareConcurrency || 8) <= 4 ||
    (typeof memory === "number" && memory <= 4)
  );
}

function bendingPanelOpen() {
  return document.querySelector(".lg-glass.glass-solid") !== null;
}

/** Times a short run of frames while the glass bends; a slow run turns the bend off for the session. */
export function probeGlassBend() {
  if (probing || !bendingPanelOpen()) return;
  const now = performance.now();
  if (now - lastProbeAt < PROBE_GAP_MS) return;
  probing = true;
  lastProbeAt = now;
  const gaps: number[] = [];
  let last = now;
  const tick = (time: number) => {
    if (root().dataset.glassBend) {
      probing = false;
      return;
    }
    gaps.push(time - last);
    last = time;
    if (gaps.length < PROBE_FRAMES) {
      requestAnimationFrame(tick);
      return;
    }
    probing = false;
    const sorted = gaps.slice(2).sort((a, b) => a - b);
    const frame = sorted[Math.floor(sorted.length / 2)] || 16.7;
    const slow = sorted.filter((gap) => gap > Math.max(frame * 1.5, MISSED_60FPS_MS)).length;
    if (slow / sorted.length > SLOW_FRAME_RATIO) turnBendOff();
  };
  requestAnimationFrame(tick);
}

export function initGlassBend() {
  if (bendIsOff() || lowEndDevice()) root().dataset.glassBend = "off";
}

export function pauseGlassBend() {
  window.clearTimeout(resumeTimer);
  if (!root().dataset.glassBend) root().dataset.glassBend = "paused";
}

export function resumeGlassBend() {
  window.clearTimeout(resumeTimer);
  resumeTimer = window.setTimeout(() => {
    if (root().dataset.glassBend !== "paused") return;
    delete root().dataset.glassBend;
    probeGlassBend();
  }, RESUME_DELAY_MS);
}
