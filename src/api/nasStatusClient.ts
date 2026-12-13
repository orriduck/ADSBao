import type { NasStatusSnapshot } from "@/models/airport/nasStatusModel";

const EMPTY_SNAPSHOT: NasStatusSnapshot = {
  updatedAt: null,
  airports: {},
};

export async function fetchNasStatusSnapshot(
  signal?: AbortSignal,
): Promise<NasStatusSnapshot> {
  try {
    const response = await fetch("/api/nas-status", {
      signal,
      headers: { Accept: "application/json" },
    });
    if (!response.ok) return EMPTY_SNAPSHOT;
    const data = (await response.json()) as Partial<NasStatusSnapshot> | null;
    if (!data || typeof data !== "object" || !data.airports) {
      return EMPTY_SNAPSHOT;
    }
    return {
      updatedAt: typeof data.updatedAt === "string" ? data.updatedAt : null,
      airports: data.airports,
    };
  } catch {
    return EMPTY_SNAPSHOT;
  }
}
