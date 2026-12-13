import assert from "node:assert/strict";

import { AIRCRAFT_TRAFFIC_CONFIG } from "@/config/aviation";
import { createAircraftPositionClient } from "@/api/aircraftPositionClient";
import { createAircraftTraceClient } from "@/api/aircraftTraceClient";
import { createLocalWeatherClient } from "@/api/localWeatherClient";
import { createMetarClient } from "@/api/metarClient";
import { normalizeFlightRoute } from "@/api/flightRouteNormalizer";
import { test } from "vitest";

test("aviationData", async () => {
  const createJsonResponse = (payload, status = 200) => ({
    ok: status >= 200 && status < 300,
    status,
    headers: new Map([["content-type", "application/json"]]),
    async json() {
      return payload;
    },
    async text() {
      return JSON.stringify(payload);
    },
  });

  const createTextResponse = (
    payload,
    status = 200,
    contentType = "text/html",
  ) => ({
    ok: status >= 200 && status < 300,
    status,
    headers: new Map([["content-type", contentType]]),
    async text() {
      return payload;
    },
  });

  // ---------------------------------------------------------------------------
  // Existing tests
  // ---------------------------------------------------------------------------

  {
    const calls = [];
    const client = createMetarClient({
      fetchImpl: async (url) => {
        calls.push(url);
        return createJsonResponse([
          { rawOb: "KBOS 261254Z 27008KT 10SM CLR 12/02 A3001" },
        ]);
      },
    });

    const payload = await client.fetchMetar("kbos");

    assert.equal(calls.length, 1);
    assert.equal(calls[0], "/api/proxy/metar/KBOS");
    assert.equal(payload[0].rawOb, "KBOS 261254Z 27008KT 10SM CLR 12/02 A3001");
  }

  {
    const calls = [];
    const client = createAircraftPositionClient({
      fetchImpl: async (url) => {
        calls.push(url);
        return createJsonResponse({ ac: [{ hex: "a1b2c3", lat: 42, lon: -71 }] });
      },
    });

    const payload = await client.fetchNearbyAircraft({
      lat: 42.3656,
      lon: -71.0096,
      distNm: 15,
    });

    assert.equal(calls.length, 1);
    assert.equal(calls[0], "/api/proxy/aircraft/positions/42.3656/-71.0096/15");
    assert.equal(payload.ac[0].hex, "a1b2c3");
  }

  {
    const calls = [];
    const client = createAircraftPositionClient({
      fetchImpl: async (url) => {
        calls.push(url);
        return createJsonResponse({ ac: [] });
      },
    });

    await client.fetchNearbyAircraft({
      lat: 42.3656,
      lon: -71.0096,
    });

    assert.equal(AIRCRAFT_TRAFFIC_CONFIG.rangeNm, 80);
    assert.equal(calls[0], "/api/proxy/aircraft/positions/42.3656/-71.0096/80");
  }

  {
    const calls = [];
    const client = createAircraftTraceClient({
      fetchImpl: async (url) => {
        calls.push(url);
        return createJsonResponse({ recent: { trace: [] } });
      },
    });

    const payload = await client.fetchAircraftTrace({ hex: "a7bbe9" });

    assert.equal(calls.length, 1);
    assert.equal(calls[0], "/api/proxy/aircraft/trace/A7BBE9");
    assert.deepEqual(payload, { recent: { trace: [] } });
  }

  {
    const calls = [];
    let resolveResponse;
    const client = createAircraftTraceClient({
      fetchImpl: async (url) => {
        calls.push(url);
        return new Promise((resolve) => {
          resolveResponse = () =>
            resolve(createJsonResponse({ recent: { trace: [] } }));
        });
      },
    });

    const first = client.fetchAircraftTrace({ hex: "a7bbe9", full: true });
    const second = client.fetchAircraftTrace({ hex: "A7BBE9", full: true });
    assert.equal(calls.length, 1);
    resolveResponse();
    await Promise.all([first, second]);
    assert.deepEqual(calls, ["/api/proxy/aircraft/trace/A7BBE9?full=1"]);
  }

  {
    const calls = [];
    const client = createLocalWeatherClient({
      fetchImpl: async (url) => {
        calls.push(url);
        return createJsonResponse({
          current: {
            temperature_2m: 16.4,
            weather_code: 0,
            wind_speed_10m: 12,
          },
        });
      },
    });

    const payload = await client.fetchCurrentWeather({
      lat: 42.3656,
      lon: -71.0096,
    });

    assert.equal(calls.length, 1);
    assert.equal(calls[0], "/api/proxy/local-weather/42.3656/-71.0096");
    assert.equal(payload.current.temperature_2m, 16.4);
  }

  {
    assert.equal(AIRCRAFT_TRAFFIC_CONFIG.pollMs, 4_000);
  }

  {
    const route = normalizeFlightRoute({
      callsign: "DAL123",
      number: "123",
      airline: {
        name: "Delta Air Lines",
        icao: "DAL",
        iata: "DL",
      },
      origin: {
        icao: "EGPH",
        iata: "EDI",
        name: "Edinburgh Airport",
        municipality: "Edinburgh",
        country: "GB",
        lat: 55.950145,
        lon: -3.372288,
      },
      destination: {
        icao: "KBOS",
        iata: "BOS",
        name: "Logan International Airport",
        municipality: "Boston",
        country: "US",
        lat: 42.3643,
        lon: -71.005203,
      },
      airports: [],
      route: { icao: "EGPH-KBOS", iata: "EDI-BOS" },
      source: "vrs-standing-data",
      confidence: "reference-data",
    });

    assert.equal(route.callsign, "DAL123");
    assert.equal(route.airlineName, "Delta Air Lines");
    assert.equal(route.origin.icao, "EGPH");
    assert.equal(route.destination.iata, "BOS");
    assert.equal(route.source, "vrs-standing-data");
    assert.equal(route.confidence, "reference-data");
  }

  {
    const metarClient = createMetarClient({
      fetchImpl: async () => createTextResponse("<!doctype html><html></html>"),
    });
    const aircraftClient = createAircraftPositionClient({
      fetchImpl: async () =>
        createJsonResponse({ ac: [{ hex: "def456", lat: 33, lon: -118 }] }),
    });

    await assert.rejects(
      async () => metarClient.fetchMetar("klax"),
      /Expected JSON from \/api\/proxy\/metar\/KLAX/,
    );

    const aircraft = await aircraftClient.fetchNearbyAircraft({
      lat: 33.9425,
      lon: -118.4081,
      distNm: 20,
    });
    assert.equal(aircraft.ac[0].hex, "def456");
  }
});
