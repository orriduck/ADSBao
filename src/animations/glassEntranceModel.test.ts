import assert from "node:assert/strict";

import {
  isGlassEntranceOpen,
  nextGlassEntrancePhase,
  type GlassEntranceEvent,
  type GlassEntrancePhase,
} from "./glassEntranceModel";

function run(events: GlassEntranceEvent[], from: GlassEntrancePhase = "idle") {
  return events.reduce(nextGlassEntrancePhase, from);
}

assert.equal(run(["mount"]), "entering", "mounting a page opens the entrance window");
assert.equal(run(["mount", "ready"]), "settling", "first ready starts the settle window");
assert.equal(run(["mount", "ready", "settled"]), "done", "the window closes after the sequence");

assert.equal(
  run(["mount", "ready", "settled", "ready", "ready"]),
  "done",
  "later data refreshes never reopen the entrance",
);
assert.equal(
  run(["mount", "ready", "settled", "mount"]),
  "done",
  "a page plays its entrance once per mount",
);
assert.equal(
  run(["mount", "ready", "ready"]),
  "settling",
  "a second ready during the settle window does not restart it",
);
assert.equal(run(["ready"]), "idle", "ready before mount does nothing");
assert.equal(run(["mount", "expire"]), "done", "a page that never becomes ready stops waiting");
assert.equal(run(["mount", "settled"]), "entering", "settling requires a ready page first");

assert.equal(isGlassEntranceOpen("idle"), false);
assert.equal(isGlassEntranceOpen("entering"), true, "surfaces mounting while the page loads animate");
assert.equal(isGlassEntranceOpen("settling"), true, "surfaces revealed by the ready render animate");
assert.equal(isGlassEntranceOpen("done"), false, "remounts after the entrance stay still");

console.log("glassEntranceModel: ok");
