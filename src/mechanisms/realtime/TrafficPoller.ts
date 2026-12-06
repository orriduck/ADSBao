import { resolveNextPollDelayMs } from "@/mechanisms/realtime/pollBackoffModel";

const BROADCAST_CHANNEL_NAME = "adsbao-traffic-poll-v1";
const DEFAULT_HIDDEN_GRACE_MS = 5_000;
const DEFAULT_POLL_MS = 4_000;
const DEFAULT_BACKOFF_MAX_MS = 30_000;
const PEER_FRESHNESS_RATIO = 0.85;

export type TrafficPollState = "loading" | "live" | "stale" | "reconnecting" | "paused";

export interface TrafficPollFrame<TPayload = any> {
  key: string;
  payload: TPayload;
  receivedAt: number;
  fromPeer?: boolean;
}

export interface TrafficPollSubscription<TPayload = any> {
  key: string;
  pollMs?: number;
  backoffMaxMs?: number;
  fetcher: () => Promise<TPayload>;
  onFrame: (frame: TrafficPollFrame<TPayload>) => void;
  onError?: (error: unknown) => void;
  onState?: (state: TrafficPollState) => void;
}

interface BroadcastMessage {
  type: "frame";
  senderId: string;
  key: string;
  payload: unknown;
  receivedAt: number;
}

interface BroadcastChannelLike {
  postMessage(message: unknown): void;
  addEventListener(type: "message", listener: (event: { data: unknown }) => void): void;
  removeEventListener(type: "message", listener: (event: { data: unknown }) => void): void;
  close(): void;
}

interface DocumentVisibilityLike {
  hidden: boolean;
  addEventListener(type: "visibilitychange", listener: () => void): void;
  removeEventListener(type: "visibilitychange", listener: () => void): void;
}

type TimerHost = Pick<typeof globalThis, "setTimeout" | "clearTimeout">;

export interface TrafficPollerOptions {
  timerHost?: TimerHost;
  documentHost?: DocumentVisibilityLike | null;
  broadcastChannelFactory?: (name: string) => BroadcastChannelLike | null;
  hiddenGraceMs?: number;
  now?: () => number;
}

interface ActiveChannel {
  key: string;
  pollMs: number;
  backoffMaxMs: number;
  fetcher: () => Promise<any>;
  listeners: Set<(frame: TrafficPollFrame<any>) => void>;
  errorListeners: Set<(error: unknown) => void>;
  stateListeners: Set<(state: TrafficPollState) => void>;
  timer: ReturnType<typeof setTimeout> | null;
  inFlight: boolean;
  consecutiveFailures: number;
  lastFrameAt: number;
  lastFrame: TrafficPollFrame<any> | null;
  state: TrafficPollState;
}

function defaultBroadcastChannelFactory(name: string): BroadcastChannelLike | null {
  if (typeof BroadcastChannel === "undefined") return null;
  try {
    return new BroadcastChannel(name);
  } catch {
    return null;
  }
}

function defaultDocumentHost(): DocumentVisibilityLike | null {
  if (typeof document === "undefined") return null;
  return document;
}

/**
 * Visibility-aware, cross-tab shared HTTP poller for stateless Cloudflare Worker traffic endpoints.
 *
 * - Deduplicates identical logical keys inside a tab.
 * - Shares fresh responses across browser tabs via BroadcastChannel so N open tabs
 *   watching the same airport issue only one network request per cadence window.
 * - Pauses completely after `hiddenGraceMs` when the tab is hidden (0 requests/sec),
 *   and resumes immediately when the user returns to the tab.
 */
export class TrafficPoller {
  private readonly timerHost: TimerHost;
  private readonly documentHost: DocumentVisibilityLike | null;
  private readonly hiddenGraceMs: number;
  private readonly now: () => number;
  private readonly senderId: string;
  private readonly channels = new Map<string, ActiveChannel>();
  private readonly broadcast: BroadcastChannelLike | null;
  private hiddenPauseTimer: ReturnType<typeof setTimeout> | null = null;
  private pausedForHidden = false;
  private readonly onVisibilityChange = () => this.handleVisibilityChange();
  private readonly onBroadcastMessage = (event: { data: unknown }) => this.handleBroadcastMessage(event);

  constructor(options: TrafficPollerOptions = {}) {
    this.timerHost = options.timerHost ?? globalThis;
    this.documentHost = options.documentHost === undefined ? defaultDocumentHost() : options.documentHost;
    this.hiddenGraceMs = options.hiddenGraceMs ?? DEFAULT_HIDDEN_GRACE_MS;
    this.now = options.now ?? (() => Date.now());
    this.senderId = `tab-${Math.random().toString(36).slice(2, 10)}`;
    const factory = options.broadcastChannelFactory ?? defaultBroadcastChannelFactory;
    this.broadcast = factory(BROADCAST_CHANNEL_NAME);

    if (this.broadcast) {
      this.broadcast.addEventListener("message", this.onBroadcastMessage);
    }
    if (this.documentHost) {
      this.pausedForHidden = this.documentHost.hidden;
      this.documentHost.addEventListener("visibilitychange", this.onVisibilityChange);
    }
  }

  subscribe<TPayload = any>(sub: TrafficPollSubscription<TPayload>): () => void {
    const key = sub.key;
    if (!key) return () => {};

    let channel = this.channels.get(key);
    if (!channel) {
      channel = {
        key,
        pollMs: sub.pollMs ?? DEFAULT_POLL_MS,
        backoffMaxMs: sub.backoffMaxMs ?? DEFAULT_BACKOFF_MAX_MS,
        fetcher: sub.fetcher,
        listeners: new Set(),
        errorListeners: new Set(),
        stateListeners: new Set(),
        timer: null,
        inFlight: false,
        consecutiveFailures: 0,
        lastFrameAt: 0,
        lastFrame: null,
        state: this.pausedForHidden ? "paused" : "loading",
      };
      this.channels.set(key, channel);
    } else {
      channel.fetcher = sub.fetcher;
      channel.pollMs = Math.min(channel.pollMs, sub.pollMs ?? DEFAULT_POLL_MS);
    }

    channel.listeners.add(sub.onFrame);
    if (sub.onError) channel.errorListeners.add(sub.onError);
    if (sub.onState) {
      channel.stateListeners.add(sub.onState);
      sub.onState(channel.state);
    }

    if (channel.lastFrame) {
      sub.onFrame(channel.lastFrame);
    }

    if (!this.pausedForHidden && !channel.inFlight && channel.timer === null) {
      void this.pollNow(channel);
    }

    return () => {
      const current = this.channels.get(key);
      if (!current) return;
      current.listeners.delete(sub.onFrame);
      if (sub.onError) current.errorListeners.delete(sub.onError);
      if (sub.onState) current.stateListeners.delete(sub.onState);
      if (current.listeners.size === 0) {
        if (current.timer !== null) {
          this.timerHost.clearTimeout(current.timer);
          current.timer = null;
        }
        this.channels.delete(key);
      }
    };
  }

  retry(key: string): void {
    const channel = this.channels.get(key);
    if (!channel || this.pausedForHidden) return;
    if (channel.timer !== null) {
      this.timerHost.clearTimeout(channel.timer);
      channel.timer = null;
    }
    channel.lastFrameAt = 0;
    channel.consecutiveFailures = 0;
    void this.pollNow(channel, true);
  }

  dispose(): void {
    if (this.hiddenPauseTimer !== null) {
      this.timerHost.clearTimeout(this.hiddenPauseTimer);
      this.hiddenPauseTimer = null;
    }
    for (const channel of this.channels.values()) {
      if (channel.timer !== null) this.timerHost.clearTimeout(channel.timer);
    }
    this.channels.clear();
    if (this.documentHost) {
      this.documentHost.removeEventListener("visibilitychange", this.onVisibilityChange);
    }
    if (this.broadcast) {
      this.broadcast.removeEventListener("message", this.onBroadcastMessage);
      this.broadcast.close();
    }
  }

  private handleVisibilityChange(): void {
    if (!this.documentHost) return;
    if (this.documentHost.hidden) {
      if (this.hiddenPauseTimer !== null || this.pausedForHidden) return;
      this.hiddenPauseTimer = this.timerHost.setTimeout(() => {
        this.hiddenPauseTimer = null;
        if (!this.documentHost?.hidden) return;
        this.pausedForHidden = true;
        for (const channel of this.channels.values()) {
          if (channel.timer !== null) {
            this.timerHost.clearTimeout(channel.timer);
            channel.timer = null;
          }
          this.setState(channel, "paused");
        }
      }, this.hiddenGraceMs);
      return;
    }

    if (this.hiddenPauseTimer !== null) {
      this.timerHost.clearTimeout(this.hiddenPauseTimer);
      this.hiddenPauseTimer = null;
    }
    if (!this.pausedForHidden) return;
    this.pausedForHidden = false;
    for (const channel of this.channels.values()) {
      channel.consecutiveFailures = 0;
      if (!channel.inFlight) {
        void this.pollNow(channel, true);
      }
    }
  }

  private handleBroadcastMessage(event: { data: unknown }): void {
    const data = event?.data as Partial<BroadcastMessage> | null;
    if (!data || data.type !== "frame" || data.senderId === this.senderId || typeof data.key !== "string") {
      return;
    }
    const channel = this.channels.get(data.key);
    if (!channel) return;
    const receivedAt = typeof data.receivedAt === "number" && Number.isFinite(data.receivedAt)
      ? data.receivedAt
      : this.now();
    if (receivedAt <= channel.lastFrameAt) return;
    const frame: TrafficPollFrame = {
      key: data.key,
      payload: data.payload,
      receivedAt,
      fromPeer: true,
    };
    channel.lastFrameAt = receivedAt;
    channel.lastFrame = frame;
    channel.consecutiveFailures = 0;
    if (!this.pausedForHidden) {
      this.setState(channel, isPayloadStale(data.payload) ? "stale" : "live");
      this.reschedule(channel, channel.pollMs);
    }
    for (const listener of channel.listeners) listener(frame);
  }

  private async pollNow(channel: ActiveChannel, force = false): Promise<void> {
    if (this.pausedForHidden || channel.inFlight || !this.channels.has(channel.key)) return;
    const now = this.now();
    const freshnessWindow = Math.round(channel.pollMs * PEER_FRESHNESS_RATIO);
    if (!force && channel.lastFrameAt > 0 && now - channel.lastFrameAt < freshnessWindow) {
      this.reschedule(channel, Math.max(250, channel.pollMs - (now - channel.lastFrameAt)));
      return;
    }

    channel.inFlight = true;
    try {
      const payload = await channel.fetcher();
      if (!this.channels.has(channel.key)) return;
      const receivedAt = this.now();
      const frame: TrafficPollFrame = {
        key: channel.key,
        payload,
        receivedAt,
        fromPeer: false,
      };
      channel.lastFrameAt = receivedAt;
      channel.lastFrame = frame;
      channel.consecutiveFailures = 0;
      this.setState(channel, isPayloadStale(payload) ? "stale" : "live");
      for (const listener of channel.listeners) listener(frame);
      if (this.broadcast) {
        try {
          this.broadcast.postMessage({
            type: "frame",
            senderId: this.senderId,
            key: channel.key,
            payload,
            receivedAt,
          } satisfies BroadcastMessage);
        } catch {
          // BroadcastChannel is strictly best-effort.
        }
      }
    } catch (error) {
      if (!this.channels.has(channel.key)) return;
      channel.consecutiveFailures += 1;
      this.setState(channel, "reconnecting");
      for (const listener of channel.errorListeners) listener(error);
    } finally {
      channel.inFlight = false;
      if (!this.pausedForHidden && this.channels.has(channel.key)) {
        const delayMs = resolveNextPollDelayMs({
          baseMs: channel.pollMs,
          maxMs: channel.backoffMaxMs,
          consecutiveFailures: channel.consecutiveFailures,
        });
        this.reschedule(channel, delayMs);
      }
    }
  }

  private reschedule(channel: ActiveChannel, delayMs: number): void {
    if (channel.timer !== null) {
      this.timerHost.clearTimeout(channel.timer);
      channel.timer = null;
    }
    channel.timer = this.timerHost.setTimeout(() => {
      channel.timer = null;
      void this.pollNow(channel);
    }, Math.max(100, delayMs));
  }

  private setState(channel: ActiveChannel, nextState: TrafficPollState): void {
    if (channel.state === nextState) return;
    channel.state = nextState;
    for (const listener of channel.stateListeners) listener(nextState);
  }
}

function isPayloadStale(payload: unknown): boolean {
  return Boolean(payload && typeof payload === "object" && (payload as Record<string, unknown>).stale === true);
}

let defaultPoller: TrafficPoller | null = null;

export function getTrafficPoller(): TrafficPoller {
  if (!defaultPoller) defaultPoller = new TrafficPoller();
  return defaultPoller;
}
