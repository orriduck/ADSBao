import assert from "node:assert/strict";

import { getFlightRouteAirlineIconUrl } from "./airlineLogoModel";

assert.equal(
  getFlightRouteAirlineIconUrl({
    airlineIcao: " dal ",
  }),
  "/api/proxy/airlines/DAL",
);

assert.equal(
  getFlightRouteAirlineIconUrl({
    airline: { icao: "BAW" },
  }),
  "/api/proxy/airlines/BAW",
);

assert.equal(getFlightRouteAirlineIconUrl({ airlineIcao: "N12" }), "");
assert.equal(getFlightRouteAirlineIconUrl({ airlineIcao: "TOOLONG" }), "");
