import assert from "node:assert/strict";

import {
  MOTION_GRANTED_STORAGE_KEY,
  isRealMotionEvent,
  motionPermissionRequesters,
  probeMotionEvents,
  queryGeolocationPermission,
  readMotionGrantedFlag,
  resolveInitialMotionPermissionStatus,
  resolveMotionRequestStatus,
  shouldShowMotionEnableButton,
  shouldStartLocationWithoutAsking,
  writeMotionGrantedFlag,
} from "@/models/app/sensorPermissionModel";
import { test } from "vitest";

test("sensorPermissionModel", async () => {
  function memoryStorage() {
    const values = new Map<string, string>();
    return {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => void values.set(key, value),
      removeItem: (key: string) => void values.delete(key),
    };
  }

  function fakeSensorWindow() {
    const listeners = new Map<string, Set<(event: Event) => void>>();
    return {
      addEventListener(type: string, listener: (event: Event) => void) {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type)!.add(listener);
      },
      removeEventListener(type: string, listener: (event: Event) => void) {
        listeners.get(type)?.delete(listener);
      },
      dispatch(type: string, event: object) {
        listeners.get(type)?.forEach((listener) => listener(event as Event));
      },
      listenerCount: () =>
        [...listeners.values()].reduce((total, set) => total + set.size, 0),
    };
  }

  // Location: only a "prompt" state waits for the app's enable button.
  {
    assert.equal(shouldStartLocationWithoutAsking("granted"), true);
    assert.equal(shouldStartLocationWithoutAsking("prompt"), false);
    assert.equal(shouldStartLocationWithoutAsking("denied"), true);
    assert.equal(shouldStartLocationWithoutAsking("unknown"), true);
  }

  // Permissions API: granted / prompt / denied pass through; a missing or
  // failing API falls back to "unknown" so the old direct request still runs.
  {
    for (const state of ["granted", "prompt", "denied"] as const) {
      assert.equal(
        await queryGeolocationPermission({ query: async () => ({ state }) }),
        state,
      );
    }
    assert.equal(await queryGeolocationPermission(undefined), "unknown");
    assert.equal(await queryGeolocationPermission({}), "unknown");
    assert.equal(
      await queryGeolocationPermission({
        query: async () => {
          throw new TypeError("geolocation is not a valid permission name");
        },
      }),
      "unknown",
    );
    assert.equal(
      await queryGeolocationPermission({ query: async () => ({ state: "weird" }) }),
      "unknown",
    );
  }

  // Motion start: no API → nothing; no requestPermission → listen; iOS with the
  // remembered grant → try listening first; iOS without it → needs the button.
  {
    assert.equal(
      resolveInitialMotionPermissionStatus({
        hasOrientationApi: false,
        requiresPermission: false,
        grantedBefore: true,
      }),
      "unavailable",
    );
    assert.equal(
      resolveInitialMotionPermissionStatus({
        hasOrientationApi: true,
        requiresPermission: false,
        grantedBefore: false,
      }),
      "ready",
    );
    assert.equal(
      resolveInitialMotionPermissionStatus({
        hasOrientationApi: true,
        requiresPermission: true,
        grantedBefore: true,
      }),
      "checking",
    );
    assert.equal(
      resolveInitialMotionPermissionStatus({
        hasOrientationApi: true,
        requiresPermission: true,
        grantedBefore: false,
      }),
      "needed",
    );
  }

  // The enable button shows only when motion really needs asking.
  {
    assert.equal(shouldShowMotionEnableButton("needed"), true);
    for (const status of ["unavailable", "ready", "checking", "denied"] as const) {
      assert.equal(shouldShowMotionEnableButton(status), false, status);
    }
  }

  // Both orientation and motion must be granted for the flag to be kept.
  {
    assert.equal(resolveMotionRequestStatus(["granted", "granted"]), "ready");
    assert.equal(resolveMotionRequestStatus(["granted"]), "ready");
    assert.equal(resolveMotionRequestStatus(["granted", "denied"]), "denied");
    assert.equal(resolveMotionRequestStatus([]), "denied");
  }

  // Only Device*Event APIs exposing requestPermission are asked.
  {
    const ask = async () => "granted";
    assert.equal(motionPermissionRequesters(undefined).length, 0);
    assert.equal(
      motionPermissionRequesters({ DeviceOrientationEvent: {}, DeviceMotionEvent: {} }).length,
      0,
    );
    assert.equal(
      motionPermissionRequesters({
        DeviceOrientationEvent: { requestPermission: ask },
        DeviceMotionEvent: { requestPermission: ask },
      }).length,
      2,
    );
  }

  // Granted flag round-trips and is removed on denial.
  {
    const storage = memoryStorage();
    assert.equal(readMotionGrantedFlag(storage), false);
    writeMotionGrantedFlag(storage, true);
    assert.equal(storage.getItem(MOTION_GRANTED_STORAGE_KEY), "1");
    assert.equal(readMotionGrantedFlag(storage), true);
    writeMotionGrantedFlag(storage, false);
    assert.equal(readMotionGrantedFlag(storage), false);
    assert.equal(readMotionGrantedFlag(null), false);
    const throwing = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
      removeItem: () => {
        throw new Error("blocked");
      },
    };
    assert.equal(readMotionGrantedFlag(throwing), false);
    writeMotionGrantedFlag(throwing, true);
  }

  // Empty sensor events (desktop Chrome sends one with nulls) do not count.
  {
    assert.equal(isRealMotionEvent({ alpha: null, beta: null, gamma: null }), false);
    assert.equal(isRealMotionEvent({ alpha: 12, beta: 0, gamma: 0 }), true);
    assert.equal(isRealMotionEvent({ webkitCompassHeading: 270 }), true);
    assert.equal(
      isRealMotionEvent({ rotationRate: { alpha: null }, accelerationIncludingGravity: { x: 0.1 } }),
      true,
    );
    assert.equal(isRealMotionEvent(null), false);
  }

  // Probe: a real event resolves true and detaches; silence resolves false.
  {
    const win = fakeSensorWindow();
    const probe = probeMotionEvents(win, 50);
    win.dispatch("deviceorientation", { alpha: null, beta: null, gamma: null });
    win.dispatch("deviceorientation", { alpha: 10, beta: 20, gamma: 30 });
    assert.equal(await probe, true);
    assert.equal(win.listenerCount(), 0);

    const silent = fakeSensorWindow();
    assert.equal(await probeMotionEvents(silent, 20), false);
    assert.equal(silent.listenerCount(), 0);
  }
});
