import assert from "node:assert/strict";
import { formatAltitude, formatBearingDeg, formatDistance } from "@/utils/units";
import { headingTrend, nextLiveRoll, parseNumberText, type LiveRollGate } from "./numberText";
import { test } from "vitest";

test("numberText", async () => {
  function render(text: string) {
    const fields = parseNumberText(text);
    if (!fields) return null;
    return fields
      .map((field) => `${field.prefix}${new Intl.NumberFormat("en-US", field.format).format(field.value)}${field.suffix}`)
      .join("");
  }

  const bearing = formatBearingDeg(5);
  const altitude = formatAltitude(35_000, "fl");
  const distance = formatDistance(12.34, "nm");
  for (const text of [
    `${bearing}°`,
    `${altitude?.prefix}${altitude?.value}`,
    `${distance?.value} ${distance?.unit}`,
    "350 kt",
    "09:05",
    "30.00",
    "18° / −12°",
    "-3°C",
    "10+ SM",
    "BKN 2,500",
    "123.450",
    "1 018 hPa",
    "−1,200 fpm",
    "A320-200",
    "<1 NM",
  ]) {
    assert.equal(render(text), text, text);
  }

  assert.equal(bearing, "005");
  assert.deepEqual(parseNumberText("005°"), [
    {
      prefix: "",
      value: 5,
      format: { useGrouping: false, minimumIntegerDigits: 3, minimumFractionDigits: 0, maximumFractionDigits: 0 },
      suffix: "°",
    },
  ]);

  const clock = parseNumberText("09:05");
  assert.deepEqual(clock?.map((field) => [field.prefix, field.value, field.suffix]), [["", 9, ":"], ["", 5, ""]]);

  const temps = parseNumberText("18° / −12°");
  assert.deepEqual(temps?.map((field) => [field.prefix, field.value, field.suffix]), [["", 18, "° / "], ["−", 12, "°"]]);

  const range = parseNumberText("A320-200");
  assert.deepEqual(range?.map((field) => [field.prefix, field.value, field.suffix]), [["A", 320, "-"], ["", 200, ""]]);

  for (const text of ["—", "CLR", "", "١٢:٠٥", "1234567890123456789"]) {
    assert.equal(parseNumberText(text), null, text);
  }

  function roll(values: Array<number | string>, step: number, coolAfter: number[] = []) {
    let gate: LiveRollGate = { value: values[0], anchor: values[0], animated: false, cooling: false };
    return values.slice(1).map((value, index) => {
      if (coolAfter.includes(index)) gate = { ...gate, cooling: false };
      gate = nextLiveRoll(gate, value, step);
      return gate.animated;
    });
  }

  assert.deepEqual(roll(["12 mph", "13 mph", "14 mph", "16 mph"], 5), [false, false, false]);
  assert.deepEqual(roll(["12 mph", "13 mph", "15 mph", "17 mph"], 5), [false, false, true]);
  assert.deepEqual(roll(["9 mph", "10 mph"], 5), [true]);
  assert.deepEqual(roll(["090°", "095°", "101°"], 10), [false, true]);
  assert.deepEqual(roll(["355°", "005°"], 10), [true]);
  assert.deepEqual(roll(["—", "12 mph", "13 mph", "20 mph"], 5), [false, false, true]);
  assert.deepEqual(roll(["12 mph", "—", "30 mph"], 5), [false, true]);
  assert.deepEqual(roll(["10 mph", "20 mph", "30 mph", "40 mph"], 5), [true, false, false]);
  assert.deepEqual(roll(["10 mph", "20 mph", "30 mph", "40 mph"], 5, [2]), [true, false, true]);
  assert.deepEqual(roll(["−5°", "5°"], 5), [true]);
  assert.deepEqual(roll([120, 124, 130], 10), [false, true]);

  assert.equal(headingTrend(359, 0), 1);
  assert.equal(headingTrend(5, 355), -1);
  assert.equal(headingTrend(90, 101), 1);
  assert.equal(headingTrend(180, 170), -1);
  assert.equal(headingTrend(42, 42), 0);

  console.log("numberText.test.ts ok");
});
