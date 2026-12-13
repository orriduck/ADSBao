import assert from "node:assert/strict";
import { test } from "vitest";
import {
  formatNasNoticeSummary,
  isFaaCoveredAirport,
  parseFaaNasStatusXml,
  resolveAirportNasNotices,
} from "./nasStatusModel";

const SAMPLE_XML = `
<AIRPORT_STATUS_INFORMATION>
  <Update_Time>Sun Dec 13 17:46:56 2026 GMT</Update_Time>
  <Delay_type>
    <Name>Ground Stop Programs</Name>
    <Ground_Stop_List>
      <Program>
        <ARPT>EWR</ARPT>
        <Reason>WX:Thunderstorms</Reason>
        <End_Time>19:30Z</End_Time>
      </Program>
    </Ground_Stop_List>
  </Delay_type>
  <Delay_type>
    <Name>Ground Delay Programs</Name>
    <Ground_Delay_List>
      <Ground_Delay>
        <ARPT>SAN</ARPT>
        <Reason>airport volume</Reason>
        <Avg>39 minutes</Avg>
        <Max>1 hour and 26 minutes</Max>
      </Ground_Delay>
    </Ground_Delay_List>
  </Delay_type>
  <Delay_type>
    <Name>General Arrival/Departure Delay Info</Name>
    <Arrival_Departure_Delay_List>
      <Delay>
        <ARPT>IAH</ARPT>
        <Reason>WX:Thunderstorms</Reason>
        <Arrival_Departure Type="Departure">
          <Min>31 minutes</Min>
          <Max>45 minutes</Max>
          <Trend>Increasing</Trend>
        </Arrival_Departure>
      </Delay>
    </Arrival_Departure_Delay_List>
  </Delay_type>
  <Delay_type>
    <Name>Airport Closures</Name>
    <Airport_Closure_List>
      <Airport>
        <ARPT>FLL</ARPT>
        <Reason>!FLL 12/108 FLL AD AP CLSD TO TRANSIENT ACFT EXC 48HR PPR</Reason>
      </Airport>
    </Airport_Closure_List>
  </Delay_type>
</AIRPORT_STATUS_INFORMATION>
`;

test("nasStatusModel parses FAA XML, filters transient FBO NOTAMs, and resolves by ICAO/IATA", () => {
  const snapshot = parseFaaNasStatusXml(SAMPLE_XML);
  assert.equal(snapshot.updatedAt, "Sun Dec 13 17:46:56 2026 GMT");

  const san = resolveAirportNasNotices(snapshot, { icao: "KSAN", iata: "SAN" });
  assert.equal(san.length, 1);
  assert.equal(san[0].kind, "ground_delay");
  assert.equal(san[0].avg, "39 minutes");
  assert.equal(san[0].reason, "Airport volume");

  const ewr = resolveAirportNasNotices(snapshot, { icao: "KEWR" });
  assert.equal(ewr.length, 1);
  assert.equal(ewr[0].kind, "ground_stop");
  assert.equal(ewr[0].severity, "high");
  assert.equal(ewr[0].reason, "Thunderstorms");

  const iah = resolveAirportNasNotices(snapshot, { icao: "KIAH", iata: "IAH" });
  assert.equal(iah.length, 1);
  assert.equal(iah[0].direction, "Departure");
  assert.equal(iah[0].min, "31 minutes");

  // Transient-only PPR FBO NOTAM should be excluded
  assert.equal(resolveAirportNasNotices(snapshot, { icao: "KFLL", iata: "FLL" }).length, 0);
  assert.equal(resolveAirportNasNotices(snapshot, { icao: "KSFO", iata: "SFO" }).length, 0);

  // US airport gate
  assert.equal(isFaaCoveredAirport({ icao: "KSFO", country: "US" }), true);
  assert.equal(isFaaCoveredAirport({ icao: "PHNL" }), true);
  assert.equal(isFaaCoveredAirport({ icao: "EGLL", country: "GB" }), false);

  // Formatting EN & ZH
  const enSummary = formatNasNoticeSummary(san[0], "en");
  assert.equal(enSummary.label, "Ground Delay");
  assert.equal(enSummary.metric, "Avg 39m");
  const zhSummary = formatNasNoticeSummary(san[0], "zh-CN");
  assert.equal(zhSummary.label, "FAA 地面延误");
});
