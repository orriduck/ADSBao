import { describe, expect, it } from "vitest";
import {
  resolveVolumetricAtmosphereState,
  resolveVolumetricZoomFactor,
} from "./volumetricAtmosphereModel";

describe("volumetricAtmosphereModel", () => {
  it("maps METAR sky conditions and visibility into cloud coverage and fog density", () => {
    const clear = resolveVolumetricAtmosphereState({
      theme: "light",
      weather: { rawVisib: 10, rawWdir: 270, rawWspd: 12 },
      rawMetar: "KSFO 122356Z 27012KT 10SM CLR 18/11 A3005",
    });
    const foggyOvercast = resolveVolumetricAtmosphereState({
      theme: "light",
      weather: { rawVisib: 0.5, wxString: "FG", rawTemp: 12, rawDewp: 12, rawWdir: 290, rawWspd: 8 },
      rawMetar: "KSFO 122356Z 29008KT 1/2SM FG OVC003 12/12 A2998",
    });

    expect(clear.cloudCoverage).toBeLessThan(0.15);
    expect(clear.fogDensity).toBeLessThan(0.15);
    expect(foggyOvercast.cloudCoverage).toBeGreaterThan(0.75);
    expect(foggyOvercast.fogDensity).toBeGreaterThan(0.85);
    // Westerly wind (270°) drifts clouds eastward (+X)
    expect(clear.driftVx).toBeGreaterThan(0);
  });

  it("fades clouds and fog cleanly at high runway-detail zoom while peaking at approach/regional zoom", () => {
    const regional = resolveVolumetricZoomFactor(10);
    const detail = resolveVolumetricZoomFactor(15.5);

    expect(regional.cloudAlpha).toBeGreaterThan(0.8);
    expect(detail.cloudAlpha).toBeLessThan(0.05);
    expect(detail.fogAlpha).toBeLessThan(0.05);
  });
});
