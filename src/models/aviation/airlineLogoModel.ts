export function getFlightRouteAirlineIconUrl(route) {
  const code = String(route?.airlineIcao || route?.airline?.icao || "")
    .trim()
    .toUpperCase();
  if (!/^[A-Z]{2,3}$/.test(code)) return "";

  return `/api/proxy/airlines/${code}`;
}
