import assert from "node:assert/strict";
import { TrafficPoller } from "@/mechanisms/realtime/TrafficPoller";
import { test } from "vitest";

test("TrafficPoller", async () => {
  class FakeTimers {
    nowMs = 1_000;
    private nextId = 1;
    private timers = new Map<number, { at: number; fn: () => void }>();

    setTimeout = (fn: (...args: any[]) => void, ms = 0) => {
      const id = this.nextId++;
      this.timers.set(id, { at: this.nowMs + Math.max(0, ms), fn: () => fn() });
      return id as unknown as ReturnType<typeof setTimeout>;
    };

    clearTimeout = (id: ReturnType<typeof setTimeout> | undefined) => {
      if (id != null) this.timers.delete(id as unknown as number);
    };

    async advance(ms: number) {
      const target = this.nowMs + ms;
      while (true) {
        let nextEntry: [number, { at: number; fn: () => void }] | null = null;
        for (const entry of this.timers.entries()) {
          if (entry[1].at <= target && (!nextEntry || entry[1].at < nextEntry[1].at)) {
            nextEntry = entry;
          }
        }
        if (!nextEntry) break;
        this.timers.delete(nextEntry[0]);
        this.nowMs = nextEntry[1].at;
        nextEntry[1].fn();
        await Promise.resolve();
        await Promise.resolve();
      }
      this.nowMs = target;
    }
  }

  class FakeDocument {
    hidden = false;
    private listeners = new Set<() => void>();
    addEventListener(_type: "visibilitychange", fn: () => void) {
      this.listeners.add(fn);
    }
    removeEventListener(_type: "visibilitychange", fn: () => void) {
      this.listeners.delete(fn);
    }
    setHidden(hidden: boolean) {
      this.hidden = hidden;
      for (const fn of this.listeners) fn();
    }
  }

  class FakeBroadcastHub {
    private peers = new Set<FakeBroadcastChannel>();
    connect = () => {
      const channel = new FakeBroadcastChannel(this);
      this.peers.add(channel);
      return channel;
    };
    deliver(sender: FakeBroadcastChannel, data: unknown) {
      for (const peer of this.peers) {
        if (peer !== sender) peer.emit(data);
      }
    }
    disconnect(channel: FakeBroadcastChannel) {
      this.peers.delete(channel);
    }
  }

  class FakeBroadcastChannel {
    private listeners = new Set<(event: { data: unknown }) => void>();
    constructor(private readonly hub: FakeBroadcastHub) {}
    postMessage(data: unknown) {
      this.hub.deliver(this, data);
    }
    addEventListener(_type: "message", fn: (event: { data: unknown }) => void) {
      this.listeners.add(fn);
    }
    removeEventListener(_type: "message", fn: (event: { data: unknown }) => void) {
      this.listeners.delete(fn);
    }
    close() {
      this.hub.disconnect(this);
    }
    emit(data: unknown) {
      for (const fn of this.listeners) fn({ data });
    }
  }

  // 1. Pauses polling after hidden grace period and resumes immediately on visible
  {
    const timers = new FakeTimers();
    const doc = new FakeDocument();
    let fetchCount = 0;
    const states: string[] = [];
    const poller = new TrafficPoller({
      timerHost: timers as any,
      documentHost: doc,
      broadcastChannelFactory: () => null,
      hiddenGraceMs: 5_000,
      now: () => timers.nowMs,
    });

    const unsub = poller.subscribe({
      key: "positions:42.37:-71.01:80",
      pollMs: 4_000,
      fetcher: async () => {
        fetchCount += 1;
        return { ac: [{ hex: "abc123" }], source: "live" };
      },
      onFrame: () => {},
      onState: (state) => states.push(state),
    });

    await Promise.resolve();
    await Promise.resolve();
    assert.equal(fetchCount, 1);

    doc.setHidden(true);
    await timers.advance(5_000);
    assert.equal(states.at(-1), "paused");
    const countWhenPaused = fetchCount;

    // 10 minutes hidden -> zero additional requests
    await timers.advance(600_000);
    assert.equal(fetchCount, countWhenPaused);

    // Return to foreground -> immediate refresh
    doc.setHidden(false);
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(fetchCount, countWhenPaused + 1);
    assert.equal(states.at(-1), "live");

    unsub();
    poller.dispose();
  }

  // 2. Shares fresh frames across tabs via BroadcastChannel to prevent duplicate fetches
  {
    const timers = new FakeTimers();
    const hub = new FakeBroadcastHub();
    let tab1Fetches = 0;
    let tab2Fetches = 0;
    const tab2Frames: unknown[] = [];

    const poller1 = new TrafficPoller({
      timerHost: timers as any,
      documentHost: null,
      broadcastChannelFactory: hub.connect,
      now: () => timers.nowMs,
    });
    const poller2 = new TrafficPoller({
      timerHost: timers as any,
      documentHost: null,
      broadcastChannelFactory: hub.connect,
      now: () => timers.nowMs,
    });

    const unsub2 = poller2.subscribe({
      key: "positions:42.37:-71.01:80",
      pollMs: 4_000,
      fetcher: async () => {
        tab2Fetches += 1;
        return { ac: [{ hex: "tab2" }] };
      },
      onFrame: (frame) => tab2Frames.push(frame.payload),
    });
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(tab2Fetches, 1);

    await timers.advance(2_000);
    const unsub1 = poller1.subscribe({
      key: "positions:42.37:-71.01:80",
      pollMs: 4_000,
      fetcher: async () => {
        tab1Fetches += 1;
        return { ac: [{ hex: "tab1" }] };
      },
      onFrame: () => {},
    });
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(tab1Fetches, 1);
    // Tab 2 received Tab 1's broadcast frame and pushed its next timer back, so at +2000ms Tab 2 did not redundantly fetch.
    assert.equal(tab2Frames.length, 2);
    await timers.advance(2_000);
    assert.equal(tab2Fetches, 1);

    unsub1();
    unsub2();
    poller1.dispose();
    poller2.dispose();
  }

  console.log("TrafficPoller.test.ts ok");
});
