import assert from "node:assert/strict";

import {
  getMotionPermissionStatus,
  requestMotionPermission,
  resetMotionPermissionStoreForTests,
} from "@/dao/motionPermissionStore";
import { MOTION_GRANTED_STORAGE_KEY } from "@/models/app/sensorPermissionModel";
import { test } from "vitest";

test("motionPermissionStore", async () => {
  type Answer = "granted" | "denied";

  function installWindow({
    answers,
    grantedBefore = false,
  }: {
    answers?: { orientation: Answer; motion: Answer };
    grantedBefore?: boolean;
  }) {
    const calls: string[] = [];
    const values = new Map<string, string>();
    if (grantedBefore) values.set(MOTION_GRANTED_STORAGE_KEY, "1");
    const api = (name: "orientation" | "motion") =>
      answers
        ? {
            requestPermission: () => {
              calls.push(name);
              return Promise.resolve(answers[name]);
            },
          }
        : {};
    (globalThis as { window?: unknown }).window = {
      DeviceOrientationEvent: api("orientation"),
      DeviceMotionEvent: api("motion"),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      localStorage: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => void values.set(key, value),
        removeItem: (key: string) => void values.delete(key),
      },
    };
    resetMotionPermissionStoreForTests();
    return { calls, values };
  }

  // iOS, never granted: one tap asks orientation and motion in the same
  // synchronous turn, then remembers the grant.
  {
    const { calls, values } = installWindow({
      answers: { orientation: "granted", motion: "granted" },
    });
    assert.equal(getMotionPermissionStatus(), "needed");
    const pending = requestMotionPermission();
    assert.deepEqual(calls, ["orientation", "motion"]);
    assert.equal(await pending, "ready");
    assert.equal(values.get(MOTION_GRANTED_STORAGE_KEY), "1");
    assert.equal(getMotionPermissionStatus(), "ready");

    calls.length = 0;
    assert.equal(await requestMotionPermission(), "ready");
    assert.deepEqual(calls, []);
  }

  // A denial clears the remembered grant.
  {
    const { values } = installWindow({
      answers: { orientation: "denied", motion: "denied" },
      grantedBefore: true,
    });
    assert.equal(getMotionPermissionStatus(), "checking");
    assert.equal(await requestMotionPermission(), "denied");
    assert.equal(values.has(MOTION_GRANTED_STORAGE_KEY), false);
  }

  // Android / desktop: no requestPermission, so nothing is asked.
  {
    const { calls } = installWindow({});
    assert.equal(getMotionPermissionStatus(), "ready");
    assert.equal(await requestMotionPermission(), "ready");
    assert.deepEqual(calls, []);
  }

  delete (globalThis as { window?: unknown }).window;
});
