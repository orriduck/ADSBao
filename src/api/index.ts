import { BaseApiClient } from "./BaseApiClient";
import { airportDirectoryClient, createAirportDirectoryClient } from "./airportDirectoryClient";
import { nearbyAirportClient } from "./nearbyAirportClient";
import {
  bootstrapTrackingRun,
  mergeTrackingObservations,
  readTrackingRunDelta,
  type TrackingObservation,
  type TrackingRun,
  type TrackingRunSnapshot,
} from "./trackingRunClient";
import { fetchReverseGeocode, type ReverseGeocodeResult } from "./reverseGeocodeClient";
import { getNearbySseClient, NearbySseClient } from "./nearbySseClient";

export class AirportApiClient extends BaseApiClient {
  private readonly directory = airportDirectoryClient;
  private readonly nearby = nearbyAirportClient;

  loadAirports(params?: Parameters<typeof airportDirectoryClient.loadAirports>[0]) {
    return this.directory.loadAirports(params);
  }

  resolveAirport(
    code: unknown,
    options?: Parameters<typeof airportDirectoryClient.resolveAirport>[1],
  ) {
    return this.directory.resolveAirport(code, options);
  }

  resolveAirportSurface(
    code: unknown,
    options?: Parameters<typeof airportDirectoryClient.resolveAirportSurface>[1],
  ) {
    return this.directory.resolveAirportSurface(code, options);
  }

  resolveAirportContext(
    code: unknown,
    options?: Parameters<typeof airportDirectoryClient.resolveAirportContext>[1],
  ) {
    return this.directory.resolveAirportContext(code, options);
  }

  fetchNearby(
    ...args: Parameters<typeof nearbyAirportClient.fetchNearbyAirports>
  ) {
    return this.nearby.fetchNearbyAirports(...args);
  }
}

export class TrackingRunApiClient extends BaseApiClient {
  bootstrap(callsign: string, signal?: AbortSignal): Promise<TrackingRunSnapshot> {
    return bootstrapTrackingRun(callsign, signal);
  }

  readDelta(
    ...args: Parameters<typeof readTrackingRunDelta>
  ): ReturnType<typeof readTrackingRunDelta> {
    return readTrackingRunDelta(...args);
  }

  mergeObservations(
    ...args: Parameters<typeof mergeTrackingObservations>
  ): TrackingObservation[] {
    return mergeTrackingObservations(...args);
  }
}

export class ReverseGeocodeApiClient extends BaseApiClient {
  lookup(
    ...args: Parameters<typeof fetchReverseGeocode>
  ): Promise<ReverseGeocodeResult | null> {
    return fetchReverseGeocode(...args);
  }
}

export const airportApiClient = new AirportApiClient();
export const trackingRunApiClient = new TrackingRunApiClient();
export const reverseGeocodeApiClient = new ReverseGeocodeApiClient();

export {
  BaseApiClient,
  NearbySseClient,
  getNearbySseClient,
  createAirportDirectoryClient,
  type TrackingRun,
  type TrackingObservation,
  type TrackingRunSnapshot,
  type ReverseGeocodeResult,
};
