import assert from "node:assert/strict";

import { AIRPORT_DISCOVERY_TOPICS } from "../config/airportDiscovery";
import {
  airportDirectoryCode,
  airportDisplayCode,
  airportDisplayCodeLine,
  airportDisplayName,
  airportSubtitle,
  cleanAirportCode,
  hasStandardAirportCode,
} from "./airport";
import { test } from "vitest";

test("airport", async () => {
  const jfk = {
    icao: "KJFK",
    name: "John F. Kennedy International Airport",
    city: "New York",
    country: "US",
  };

  assert.equal(airportDisplayName(jfk, "en"), "John F. Kennedy International Airport");
  assert.equal(airportDisplayCode({ icao: "KJFK", iata: "JFK" }), "JFK");
  assert.equal(airportDisplayCode({ code: "EGLL", iata: "LHR" }), "LHR");
  assert.equal(airportDisplayCode({ iata: "BOS" }), "BOS");
  assert.equal(airportDisplayName({ icao: "KJFK", iata: "JFK" }), "JFK");
  assert.equal(airportDirectoryCode({ icao: "KJFK", iata: "JFK" }), "JFK");
  assert.equal(airportDisplayCodeLine({ icao: "KJFK", iata: "JFK" }), "JFK");
  assert.equal(cleanAirportCode("<NIL>"), "");
  assert.equal(hasStandardAirportCode({ icao: "KBOS", iata: "BOS" }), true);
  assert.equal(hasStandardAirportCode({ icao: "KTAN", iata: "" }), true);
  assert.equal(hasStandardAirportCode({ icao: "EGLL", iata: "LHR" }), true);
  assert.equal(hasStandardAirportCode({ icao: "", iata: "BOS" }), true);
  assert.equal(hasStandardAirportCode({ icao: "NH67", iata: "" }), false);
  assert.equal(hasStandardAirportCode({ icao: "6MA2", iata: "" }), false);
  assert.equal(hasStandardAirportCode({ icao: "K1B6", iata: "" }), false);
  assert.equal(hasStandardAirportCode({ icao: "1B9", iata: "" }), false);
  assert.equal(hasStandardAirportCode({ icao: "US0370", iata: "BNH" }), false);
  assert.equal(hasStandardAirportCode({ icao: "MA87", iata: "BNH" }), false);
  assert.equal(hasStandardAirportCode({ icao: "<NIL>", iata: "<NIL>" }), false);
  assert.equal(airportDisplayCodeLine({ icao: "KDAW", iata: "<NIL>" }), "KDAW");
  assert.equal(
    airportDisplayCodeLine({ icao: "<NIL>", iata: "<NIL>", localCode: "MA17" }),
    "MA17",
  );
  assert.equal(airportDisplayName(jfk, "zh-CN"), "约翰·F·肯尼迪国际机场");
  assert.equal(airportSubtitle(jfk, "zh-CN"), "🇺🇸 纽约 · 美国");
  assert.equal(
    airportDisplayName({ icao: "XXXX", name: "Example Airport" }, "zh-CN"),
    "Example Airport",
  );
  assert.equal(
    airportDisplayName(
      {
        icao: "ZSPD",
        name: "Shanghai Pudong International Airport",
        localizedName: "上海浦东国际机场",
      },
      "zh-CN",
    ),
    "上海浦东国际机场",
  );
  assert.equal(
    airportDisplayName(
      {
        icao: "KDEN",
        name: "Denver International Airport",
        localizedName: "   ",
      },
      "zh-CN",
    ),
    "Denver International Airport",
  );

  const homepageAirports = AIRPORT_DISCOVERY_TOPICS.flatMap((topic) => topic.airports);
  for (const airport of homepageAirports) {
    assert.notEqual(
      airportDisplayName(airport, "zh-CN"),
      airport.name,
      `${airport.icao} homepage airport needs a zh-CN name`,
    );
    assert.notEqual(
      airportSubtitle(airport, "zh-CN"),
      airportSubtitle(airport, "en"),
      `${airport.icao} homepage airport needs a zh-CN city/country subtitle`,
    );
  }

  console.log("airport.test.ts: ok");
});
