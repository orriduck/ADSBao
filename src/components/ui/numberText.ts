import type { Format } from "@number-flow/react";
import { signedBearingDelta } from "@/utils/math";

export type NumberTextField = {
  prefix: string;
  value: number;
  format: Format;
  suffix: string;
};

const NUMBER_PATTERN = /([-−]?)(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?/g;
const MAX_DIGITS = 15;

// Splits an already-formatted reading ("090°", "09:05", "FL 350", "18° / −12°",
// "BKN 2,500", "10+ SM") into numeric fields whose en-US formatting reproduces
// the source text exactly, so padding, separators and units survive the roll.
// Returns null when the text has no animatable digits ("—", "CLR").
export function parseNumberText(text: string): NumberTextField[] | null {
  const fields: NumberTextField[] = [];
  let literal = "";
  let cursor = 0;
  for (const match of text.matchAll(NUMBER_PATTERN)) {
    const [whole, rawSign, integer, fraction = ""] = match;
    const start = match.index;
    const signAttached = rawSign !== "" && (start === 0 || !/[\p{L}\p{N}]/u.test(text[start - 1]));
    const sign = signAttached ? rawSign : "";
    const digits = integer.replace(/,/g, "");
    literal += text.slice(cursor, start) + (signAttached ? "" : rawSign);
    cursor = start + whole.length;
    if (digits.length + fraction.length > MAX_DIGITS) {
      literal += whole.slice(rawSign.length);
      continue;
    }
    if (fields.length) fields[fields.length - 1].suffix = literal;
    fields.push({
      prefix: fields.length ? sign : literal + sign,
      value: Number(fraction ? `${digits}.${fraction}` : digits),
      format: {
        useGrouping: integer.includes(","),
        minimumIntegerDigits: digits.length,
        minimumFractionDigits: fraction.length,
        maximumFractionDigits: fraction.length,
      },
      suffix: "",
    });
    literal = "";
  }
  if (!fields.length) return null;
  fields[fields.length - 1].suffix = literal + text.slice(cursor);
  return fields;
}

// A bearing rolls toward its new value the short way round: 359° → 000° rolls
// forward through north, not back through 180°.
export function headingTrend(oldValue: number, value: number) {
  return Math.sign(signedBearingDelta(oldValue, value));
}

// The hundreds digit of a bearing only reaches 3, so it wraps 3 → 0 in one step.
export const HEADING_DIGITS = { 2: { max: 3 } };

export const LIVE_ROLL_STEPS = { speed: 5, heading: 10, altitude: 50 } as const;

export type LiveRollGate = {
  value: number | string;
  anchor: number | string;
  animated: boolean;
  cooling: boolean;
};

function leadingValue(value: number | string) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const field = parseNumberText(value)?.[0];
  if (!field) return null;
  return /[-−]$/.test(field.prefix) ? -field.value : field.value;
}

function digitCount(value: number | string) {
  return String(value).replace(/\D/g, "").length;
}

// Fast readouts (here-mode speed, heading, altitude) change every second.
// They roll only when the shown number moved by `step` since the last roll,
// or gained/lost a digit, and never while the previous roll's cooldown runs;
// every other update swaps the digits without animation.
export function nextLiveRoll(gate: LiveRollGate, value: number | string, step: number): LiveRollGate {
  const anchor = leadingValue(gate.anchor);
  const next = leadingValue(value);
  const animated =
    !gate.cooling &&
    anchor != null &&
    next != null &&
    (Math.abs(next - anchor) >= step || digitCount(gate.anchor) !== digitCount(value));
  return {
    value,
    anchor: animated || anchor == null ? value : gate.anchor,
    animated,
    cooling: gate.cooling || animated,
  };
}
