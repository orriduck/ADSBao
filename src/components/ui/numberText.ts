import type { Format } from "@number-flow/react";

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
