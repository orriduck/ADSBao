import { trackingRunApiClient, type TrackingRunApiClient } from "@/api";
import { trackedFlightDao, type TrackedFlightDao } from "@/dao";

/**
 * Domain service coordinating tracked flight persistence and server tracking runs.
 */
export class FlightTrackingService {
  private readonly api: TrackingRunApiClient;
  private readonly dao: TrackedFlightDao;

  constructor(
    api: TrackingRunApiClient = trackingRunApiClient,
    dao: TrackedFlightDao = trackedFlightDao,
  ) {
    this.api = api;
    this.dao = dao;
  }

  bootstrapRun(callsign: string, signal?: AbortSignal) {
    return this.api.bootstrap(callsign, signal);
  }

  readDelta(...args: Parameters<TrackingRunApiClient["readDelta"]>) {
    return this.api.readDelta(...args);
  }

  readCachedMetadata(...args: Parameters<TrackedFlightDao["read"]>) {
    return this.dao.read(...args);
  }

  saveCachedMetadata(...args: Parameters<TrackedFlightDao["save"]>) {
    return this.dao.save(...args);
  }
}

export const flightTrackingService = new FlightTrackingService();
