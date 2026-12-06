import assert from "node:assert/strict";

import {
  enrichAircraftWithRoutes,
  mergeTrackedAircraftIntoNearby,
  resolveAirportProfile,
  resolveAirportExplorerSelection,
} from "@/models/airport/airportExplorerModel";
import { ARRIVAL, DEPARTURE, UNKNOWN } from "@/utils/aircraftMovement";

const fallbackProfile = resolveAirportProfile({ icao: "kbos" });
assert.equal(fallbackProfile.icao, "KBOS");
assert.equal(fallbackProfile.iata, "BOS");
assert.equal(fallbackProfile.name, "Boston Logan International Airport");
assert.equal(fallbackProfile.lat, 42.3656);
assert.equal(fallbackProfile.lon, -71.0096);

const staleRouteProfile = resolveAirportProfile({
  icao: "kbos",
  airport: {
    icao: "KSEA",
    iata: "SEA",
    name: "Seattle-Tacoma International Airport",
    city: "Seattle",
    country: "United States",
    lat: 47.4502,
    lon: -122.3088,
  },
});
assert.equal(staleRouteProfile.icao, "KBOS");
assert.equal(staleRouteProfile.iata, "BOS");
assert.equal(staleRouteProfile.city, "Boston");
assert.equal(staleRouteProfile.lat, 42.3656);
assert.equal(staleRouteProfile.lon, -71.0096);

const providedProfile = resolveAirportProfile({
  icao: "ksea",
  airport: {
    icao: "KSEA",
    iata: "SEA",
    name: "Seattle-Tacoma International Airport",
    city: "Seattle",
    country: "United States",
    lat: 47.4502,
    lon: -122.3088,
  },
});
assert.equal(providedProfile.icao, "KSEA");
assert.equal(providedProfile.iata, "SEA");
assert.equal(providedProfile.city, "Seattle");

const emptyNameProfile = resolveAirportProfile({
  icao: "kbos",
  airport: {
    icao: "KBOS",
    iata: "BOS",
    name: "",
    city: "Boston",
  },
});
assert.equal(emptyNameProfile.name, "Boston Logan International Airport");

const localizedProfile = resolveAirportProfile({
  icao: "zspd",
  airport: {
    icao: "ZSPD",
    iata: "PVG",
    name: "Shanghai Pudong International Airport",
    localizedName: "上海浦东国际机场",
  },
});
assert.equal(localizedProfile.localizedName, "上海浦东国际机场");

const unresolvedProfile = resolveAirportProfile({ icao: "KOWD" });
assert.equal(unresolvedProfile.lat, null);
assert.equal(unresolvedProfile.lon, null);

const enriched = enrichAircraftWithRoutes({
  airportProfile: fallbackProfile,
  aircraft: [
    { icao24: "a1", callsign: " DAL 123 " },
    { icao24: "a2", callsign: "JBU456" },
    { icao24: "a3", callsign: "N12345" },
  ],
  routesByCallsign: {
    DAL123: {
      origin: { icao: "KBOS", iata: "BOS" },
      destination: { icao: "KATL", iata: "ATL" },
    },
    JBU456: {
      origin: { icao: "KLAX", iata: "LAX" },
      destination: { icao: "KBOS", iata: "BOS" },
    },
    N12345: {
      origin: { icao: "KJFK", iata: "JFK" },
      destination: { icao: "KORD", iata: "ORD" },
    },
  },
});

assert.equal(enriched[0].movement, DEPARTURE);
assert.equal(enriched[0].flightRouteLabel, "BOS -> ATL");
assert.equal(enriched[0].airportContext.airportIcao, "KBOS");
assert.equal(enriched[0].airportContext.movement, "departure");
assert.equal(enriched[1].movement, ARRIVAL);
assert.equal(enriched[1].flightRouteLabel, "LAX -> BOS");
assert.equal(enriched[1].airportContext.movement, "arrival");
assert.equal(enriched[2].movement, UNKNOWN);
assert.equal(enriched[2].flightRouteLabel, "JFK -> ORD");
assert.equal(enriched[2].airportContext.movement, "unknown");

const selection = resolveAirportExplorerSelection({
  aircraft: [
    { icao24: "a1", callsign: "DAL123" },
    { icao24: "", callsign: "JBU456" },
  ],
  selectedAircraftId: "JBU456",
  airports: [{ icao: "KBOS" }, { icao: "KJFK" }],
  selectedAirportIcao: "KJFK",
  navaids: [
    {
      id: 86260,
      ident: "BOS",
      name: "Boston",
      type: "VORTAC",
      lat: 42.357,
      lon: -70.989,
      frequencyKhz: 112700,
      distanceNm: 0.9,
    },
  ],
  selectedNavaidKey: "86260-BOS",
  reportingPoints: [
    {
      id: "rp-alpha",
      name: "ALPHA",
      lat: 42.35,
      lon: -71.1,
    },
  ],
  selectedReportingPointKey: "rp-alpha-ALPHA",
  airspaces: [
    { id: "airspace-1", name: "Boston Class B" },
    { id: "airspace-2", name: "Boston Class B shelf" },
  ],
  selectedAirspaceId: "airspace-2",
  selectedAirspaceIds: ["airspace-1", "airspace-2"],
  candidateWatchingSpots: [
    {
      id: "osm-node-1",
      name: "Piers Park",
      lat: 42.364,
      lon: -71.037,
    },
  ],
  selectedCandidateWatchingSpotId: "osm-node-1",
});

assert.equal(selection.selectedAircraft.callsign, "JBU456");
assert.equal(selection.selectedAircraftStillVisible, true);
assert.equal(selection.selectedAirport.icao, "KJFK");
assert.equal(selection.selectedNavaid.ident, "BOS");
assert.equal(selection.selectedNavaidStillVisible, true);
assert.equal(selection.selectedReportingPoint.name, "ALPHA");
assert.equal(selection.selectedReportingPointStillVisible, true);
assert.equal(selection.selectedAirspace.name, "Boston Class B shelf");
assert.deepEqual(
  selection.selectedAirspaces.map((airspace) => airspace.name),
  ["Boston Class B", "Boston Class B shelf"],
);
assert.equal(selection.selectedAirspaceStillVisible, true);
assert.equal(selection.selectedCandidateWatchingSpot.name, "Piers Park");
assert.equal(selection.selectedCandidateWatchingSpotStillVisible, true);

const missingSelection = resolveAirportExplorerSelection({
  aircraft: [{ icao24: "a1", callsign: "DAL123" }],
  selectedAircraftId: "gone",
  airports: [{ icao: "KBOS" }],
  selectedAirportIcao: "KJFK",
  navaids: [],
  selectedNavaidKey: "86260-BOS",
  reportingPoints: [],
  selectedReportingPointKey: "rp-alpha-ALPHA",
  airspaces: [],
  selectedAirspaceId: "airspace-1",
  candidateWatchingSpots: [],
  selectedCandidateWatchingSpotId: "osm-node-1",
});

assert.equal(missingSelection.selectedAircraft, null);
assert.equal(missingSelection.selectedAircraftStillVisible, false);
assert.equal(missingSelection.selectedAirport, null);
assert.equal(missingSelection.selectedNavaid, null);
assert.equal(missingSelection.selectedNavaidStillVisible, false);
assert.equal(missingSelection.selectedReportingPoint, null);
assert.equal(missingSelection.selectedReportingPointStillVisible, false);
assert.equal(missingSelection.selectedAirspace, null);
assert.deepEqual(missingSelection.selectedAirspaces, []);
assert.equal(missingSelection.selectedAirspaceStillVisible, false);
assert.equal(missingSelection.selectedCandidateWatchingSpot, null);
assert.equal(missingSelection.selectedCandidateWatchingSpotStillVisible, false);

const mergedTracked = mergeTrackedAircraftIntoNearby({
  trackedAircraft: {
    icao24: "406e10",
    callsign: "VIR26Q",
    origin: "JFK",
    destination: "LHR",
    route: "JFK LHR",
    flightRoute: {
      origin: { iata: "JFK" },
      destination: { iata: "LHR" },
    },
    flightRouteLabel: "JFK -> LHR",
    lat: 46.1,
    lon: -64.1,
    altitude: 41000,
    positionTime: 1,
  },
  nearbyAircraft: [
    {
      icao24: "406e10",
      callsign: "G-VDIA",
      lat: 46.5,
      lon: -63.5,
      altitude: 40975,
      positionTime: 2,
    },
  ],
});

assert.equal(mergedTracked.length, 1);
assert.equal(mergedTracked[0].callsign, "VIR26Q");
assert.equal(mergedTracked[0].origin, "JFK");
assert.equal(mergedTracked[0].destination, "LHR");
assert.equal(mergedTracked[0].flightRouteLabel, "JFK -> LHR");
assert.equal(mergedTracked[0].lat, 46.5);
assert.equal(mergedTracked[0].altitude, 40975);

const mergedTrackedByCallsign = mergeTrackedAircraftIntoNearby({
  trackedAircraft: {
    icao24: "",
    callsign: "CPA812",
    origin: "HKG",
    destination: "BOS",
    lat: 42.3,
    lon: -72.1,
    altitude: 11800,
    positionTime: 1,
  },
  nearbyAircraft: [
    {
      icao24: "780abc",
      callsign: " CPA812 ",
      lat: 42.5,
      lon: -71.6,
      altitude: 10400,
      positionTime: 2,
    },
  ],
});

assert.equal(mergedTrackedByCallsign.length, 1);
assert.equal(mergedTrackedByCallsign[0].callsign, "CPA812");
assert.equal(mergedTrackedByCallsign[0].origin, "HKG");
assert.equal(mergedTrackedByCallsign[0].destination, "BOS");
assert.equal(mergedTrackedByCallsign[0].lat, 42.5);
assert.equal(mergedTrackedByCallsign[0].lon, -71.6);
assert.equal(mergedTrackedByCallsign[0].altitude, 10400);
