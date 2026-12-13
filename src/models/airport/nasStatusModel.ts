// Pure domain model for FAA NAS Status operational advisories
// (Ground Stops, Ground Delay Programs, Arrival/Departure Delays, Closures).
// Zero external dependencies so it runs identically in Cloudflare Workers,
// Vite dev middleware, browser, and unit tests.

export type NasNoticeKind =
  | "ground_stop"
  | "ground_delay"
  | "delay"
  | "closure";

export type NasNoticeSeverity = "high" | "medium";

export interface NasAirportNotice {
  airport: string;
  kind: NasNoticeKind;
  severity: NasNoticeSeverity;
  direction?: "Arrival" | "Departure";
  avg?: string;
  min?: string;
  max?: string;
  trend?: string;
  endTime?: string;
  reason: string;
}

export interface NasStatusSnapshot {
  updatedAt: string | null;
  airports: Record<string, NasAirportNotice[]>;
}

const SEVERITY_RANK: Record<NasNoticeKind, number> = {
  ground_stop: 0,
  closure: 1,
  ground_delay: 2,
  delay: 3,
};

function decodeXmlEntities(text: string): string {
  return text
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'")
    .replace(/\s+/g, " ")
    .trim();
}

function extractTag(block: string, tagName: string): string {
  const match = block.match(
    new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, "i"),
  );
  return match ? decodeXmlEntities(match[1]) : "";
}

function extractBlocks(xml: string, tagName: string): string[] {
  const matches: string[] = [];
  const regex = new RegExp(
    `<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`,
    "gi",
  );
  let match: RegExpExecArray | null;
  while ((match = regex.exec(xml)) !== null) {
    matches.push(match[0]);
  }
  return matches;
}

function cleanFaaReason(raw: string): string {
  const normalized = raw
    .replace(/^(?:WX|VOL|RWY|EQ|OTHER|TM Initiatives)\s*:\s*/i, "")
    .replace(/^MIT\s*:\s*/i, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!normalized) return "";
  const cased =
    normalized[0] === normalized[0].toLowerCase() &&
    normalized[0] !== normalized[0].toUpperCase()
      ? `${normalized[0].toUpperCase()}${normalized.slice(1)}`
      : normalized;
  if (cased.length > 96) {
    return `${cased.slice(0, 93).trimEnd()}…`;
  }
  return cased;
}

function pushNotice(
  airports: Record<string, NasAirportNotice[]>,
  notice: NasAirportNotice,
) {
  const code = notice.airport.trim().toUpperCase();
  if (!/^[A-Z0-9]{3,4}$/.test(code)) return;
  const list = airports[code] || (airports[code] = []);
  list.push({ ...notice, airport: code });
}

export function parseFaaNasStatusXml(xml: string): NasStatusSnapshot {
  if (!xml || typeof xml !== "string") {
    return { updatedAt: null, airports: {} };
  }

  const updatedAt = extractTag(xml, "Update_Time") || null;
  const airports: Record<string, NasAirportNotice[]> = {};

  // 1. Ground Stop Programs
  for (const listBlock of extractBlocks(xml, "Ground_Stop_List")) {
    for (const program of extractBlocks(listBlock, "Program")) {
      const airport = extractTag(program, "ARPT");
      if (!airport) continue;
      pushNotice(airports, {
        airport,
        kind: "ground_stop",
        severity: "high",
        reason: cleanFaaReason(extractTag(program, "Reason")),
        endTime: extractTag(program, "End_Time") || undefined,
      });
    }
  }

  // 2. Ground Delay Programs
  for (const listBlock of extractBlocks(xml, "Ground_Delay_List")) {
    for (const gd of extractBlocks(listBlock, "Ground_Delay")) {
      const airport = extractTag(gd, "ARPT");
      if (!airport) continue;
      pushNotice(airports, {
        airport,
        kind: "ground_delay",
        severity: "medium",
        avg: extractTag(gd, "Avg") || undefined,
        max: extractTag(gd, "Max") || undefined,
        reason: cleanFaaReason(extractTag(gd, "Reason")),
      });
    }
  }

  // 3. General Arrival / Departure Delays
  for (const listBlock of extractBlocks(xml, "Arrival_Departure_Delay_List")) {
    for (const delay of extractBlocks(listBlock, "Delay")) {
      const airport = extractTag(delay, "ARPT");
      if (!airport) continue;
      const adMatch = delay.match(
        /<Arrival_Departure\s+Type="(Arrival|Departure)"[^>]*>([\s\S]*?)<\/Arrival_Departure>/i,
      );
      const direction =
        adMatch?.[1] === "Arrival"
          ? "Arrival"
          : adMatch?.[1] === "Departure"
            ? "Departure"
            : undefined;
      const inner = adMatch?.[2] || delay;
      pushNotice(airports, {
        airport,
        kind: "delay",
        severity: "medium",
        direction,
        min: extractTag(inner, "Min") || undefined,
        max: extractTag(inner, "Max") || undefined,
        trend: extractTag(inner, "Trend") || undefined,
        reason: cleanFaaReason(extractTag(delay, "Reason")),
      });
    }
  }

  // 4. Airport Closures (skip transient/GA-only PPR FBO NOTAMs that don't close commercial ops)
  for (const listBlock of extractBlocks(xml, "Airport_Closure_List")) {
    for (const closure of extractBlocks(listBlock, "Airport")) {
      const airport = extractTag(closure, "ARPT");
      const rawReason = extractTag(closure, "Reason");
      if (!airport) continue;
      if (
        /CLSD\s+TO\s+(?:NON[\s-]?SKED\s+|UNSKED\s+)?(?:TRANSIENT|GA\b|NON[\s-]?SKED|UNSKED)/i.test(
          rawReason,
        ) ||
        /\bEXC\s+(?:\d+\s*HR\s+)?PPR\b/i.test(rawReason)
      ) {
        continue;
      }
      pushNotice(airports, {
        airport,
        kind: "closure",
        severity: "high",
        reason: cleanFaaReason(rawReason),
        endTime: extractTag(closure, "Reopen") || undefined,
      });
    }
  }

  for (const code of Object.keys(airports)) {
    airports[code].sort((a, b) => SEVERITY_RANK[a.kind] - SEVERITY_RANK[b.kind]);
  }

  return { updatedAt, airports };
}

export function isFaaCoveredAirport({
  icao = "",
  country = "",
}: {
  icao?: string;
  country?: string;
}): boolean {
  const c = String(country || "").trim().toUpperCase();
  if (c === "US" || c === "USA" || c === "UNITED STATES") return true;
  const code = String(icao || "").trim().toUpperCase();
  return /^(K[A-Z0-9]{3}|P[AHG][A-Z0-9]{2}|TJ[A-Z0-9]{2})$/.test(code);
}

export function resolveAirportNasNotices(
  snapshot: NasStatusSnapshot | null | undefined,
  { icao = "", iata = "" }: { icao?: string; iata?: string },
): NasAirportNotice[] {
  if (!snapshot?.airports) return [];
  const candidates = new Set<string>();
  const cleanIata = String(iata || "").trim().toUpperCase();
  const cleanIcao = String(icao || "").trim().toUpperCase();
  if (cleanIata) candidates.add(cleanIata);
  if (cleanIcao) {
    candidates.add(cleanIcao);
    if (cleanIcao.length === 4 && cleanIcao.startsWith("K")) {
      candidates.add(cleanIcao.slice(1));
    }
  }
  for (const code of candidates) {
    const found = snapshot.airports[code];
    if (Array.isArray(found) && found.length > 0) {
      return found;
    }
  }
  return [];
}

function compactDuration(value: string | undefined, isZh: boolean): string {
  if (!value) return "";
  const cleaned = value.trim();
  if (isZh) {
    return cleaned
      .replace(/\bhours?\b/gi, "小时")
      .replace(/\bminutes?\b/gi, "分钟")
      .replace(/\band\b/gi, "")
      .replace(/\s+/g, " ")
      .trim();
  }
  return cleaned
    .replace(/\s*hours?\b/gi, "h")
    .replace(/\s*minutes?\b/gi, "m")
    .replace(/\band\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function formatNasNoticeSummary(
  notice: NasAirportNotice,
  locale = "en",
): { label: string; metric: string; detail: string } {
  const isZh = String(locale || "").startsWith("zh");

  if (notice.kind === "ground_stop") {
    const label = isZh ? "FAA 地面停飞" : "Ground Stop";
    const metric = notice.endTime
      ? isZh
        ? `预计至 ${notice.endTime}`
        : `until ${notice.endTime}`
      : "";
    return { label, metric, detail: notice.reason };
  }

  if (notice.kind === "closure") {
    const label = isZh ? "FAA 机场关闭" : "Airport Closure";
    const metric = notice.endTime
      ? isZh
        ? `重开 ${notice.endTime}`
        : `reopens ${notice.endTime}`
      : "";
    return { label, metric, detail: notice.reason };
  }

  if (notice.kind === "ground_delay") {
    const label = isZh ? "FAA 地面延误" : "Ground Delay";
    const avg = compactDuration(notice.avg, isZh);
    const metric = avg ? (isZh ? `平均 ${avg}` : `Avg ${avg}`) : "";
    return { label, metric, detail: notice.reason };
  }

  const label =
    notice.direction === "Arrival"
      ? isZh
        ? "进港延误"
        : "Arrival Delay"
      : notice.direction === "Departure"
        ? isZh
          ? "离港延误"
          : "Departure Delay"
        : isZh
          ? "FAA 运行延误"
          : "Traffic Delay";
  const min = compactDuration(notice.min, isZh);
  const max = compactDuration(notice.max, isZh);
  const metric = min && max ? `${min}–${max}` : max || min;
  return { label, metric, detail: notice.reason };
}
