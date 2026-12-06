import {
  aircraftMatchesFilters,
  aircraftTypeLabel,
  getAircraftTypeGroups,
  isAltitudeSelectionAll,
  normalizeAltitudeLevelSelection,
  summarizeAltitudeSelection,
} from "@/models/aircraft/aircraftFilters";

/**
 * Domain service encapsulating aircraft filtering, type grouping, and altitude predicates.
 */
export class AircraftFilterService {
  matches(
    ...args: Parameters<typeof aircraftMatchesFilters>
  ): boolean {
    return aircraftMatchesFilters(...args);
  }

  filterList<T extends Record<string, unknown>>(
    aircraft: readonly T[],
    filters: Parameters<typeof aircraftMatchesFilters>[1],
  ): T[] {
    return aircraft.filter((item) => aircraftMatchesFilters(item, filters));
  }

  getTypeGroups(
    ...args: Parameters<typeof getAircraftTypeGroups>
  ) {
    return getAircraftTypeGroups(...args);
  }

  typeLabel(aircraft?: Parameters<typeof aircraftTypeLabel>[0]) {
    return aircraftTypeLabel(aircraft);
  }

  normalizeAltitudes(value: unknown) {
    return normalizeAltitudeLevelSelection(value);
  }

  isAllAltitudes(value: unknown) {
    return isAltitudeSelectionAll(value);
  }

  summarizeAltitudes(
    ...args: Parameters<typeof summarizeAltitudeSelection>
  ) {
    return summarizeAltitudeSelection(...args);
  }
}

export const aircraftFilterService = new AircraftFilterService();
