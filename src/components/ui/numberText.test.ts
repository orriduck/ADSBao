import assert from "node:assert/strict";
import { formatAltitude, formatBearingDeg, formatDistance } from "@/utils/units";
import { parseNumberText } from "./numberText";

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

console.log("numberText.test.ts ok");
