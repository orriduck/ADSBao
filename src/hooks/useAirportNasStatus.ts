import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { fetchNasStatusSnapshot } from "@/api/nasStatusClient";
import {
  isFaaCoveredAirport,
  resolveAirportNasNotices,
  type NasAirportNotice,
} from "@/models/airport/nasStatusModel";

const NAS_STATUS_STALE_MS = 2 * 60_000;
const NAS_STATUS_GC_MS = 10 * 60_000;
const NAS_STATUS_REFETCH_MS = 3 * 60_000;

export function useAirportNasStatus({
  icao = "",
  iata = "",
  country = "",
  enabled = true,
}: {
  icao?: string;
  iata?: string;
  country?: string;
  enabled?: boolean;
}): NasAirportNotice[] {
  const shouldFetch =
    Boolean(enabled) && isFaaCoveredAirport({ icao, country });

  const { data } = useQuery({
    queryKey: ["faa-nas-status"],
    queryFn: ({ signal }) => fetchNasStatusSnapshot(signal),
    enabled: shouldFetch,
    staleTime: NAS_STATUS_STALE_MS,
    gcTime: NAS_STATUS_GC_MS,
    refetchInterval: shouldFetch ? NAS_STATUS_REFETCH_MS : false,
    refetchOnWindowFocus: false,
    retry: 0,
  });

  return useMemo(
    () => (shouldFetch ? resolveAirportNasNotices(data, { icao, iata }) : []),
    [data, iata, icao, shouldFetch],
  );
}
