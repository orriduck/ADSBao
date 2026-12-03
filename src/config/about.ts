import { ADSBAO_SITE_VERSION } from "./siteMeta";

export const ABOUT_BUILD_META = {
  version: {
    label: "Version",
    labelKey: "about.meta.version",
    value: ADSBAO_SITE_VERSION,
  },
  sections: [
    {
      label: "Stack",
      labelKey: "about.meta.stack",
      layout: "compact-grid",
      items: ["React 19", "Vite 8", "Tailwind CSS v4", "MapLibre + Leaflet"],
    },
    {
      label: "Architecture",
      labelKey: "about.meta.architecture",
      items: [
        "Cloudflare Workers",
        "Durable Objects + D1",
        "Vite static frontend",
        "Same-origin SSE & proxy",
      ],
    },
  ],
};

export type AboutDataSource = {
  glyph: string;
  titleKey: string;
  title: string;
  descriptionKey: string;
  description: string;
  host: string;
  href: string;
  licenseLabel?: string;
  licenseHref?: string;
};

export const ABOUT_DATA_SOURCES: AboutDataSource[] = [
  {
    glyph: "ADS-B",
    titleKey: "about.sources.adsbLol.title",
    title: "adsb.lol Aircraft Feed",
    descriptionKey: "about.sources.adsbLol.description",
    description:
      "Crowdsourced ADS-B positions for nearby traffic and recent flight traces for selected aircraft. Data from adsb.lol, available under the Open Database License (ODbL) 1.0.",
    host: "adsb.lol",
    href: "https://www.adsb.lol/",
    licenseLabel: "ODbL 1.0",
    licenseHref: "https://opendatacommons.org/licenses/odbl/1-0/",
  },
  {
    glyph: "ADS-B",
    titleKey: "about.sources.adsbFi.title",
    title: "adsb.fi Aircraft Feed",
    descriptionKey: "about.sources.adsbFi.description",
    description:
      "Crowdsourced ADS-B positions feed for personal, non-commercial use. Cited with link to adsb.fi per the adsb.fi open data terms.",
    host: "adsb.fi",
    href: "https://adsb.fi/",
    licenseLabel: "Open Data Terms",
    licenseHref: "https://github.com/adsbfi/opendata#terms",
  },
  {
    glyph: "ADS-B",
    titleKey: "about.sources.flyItalyAdsb.title",
    title: "FlyItalyADSB Aircraft Feed",
    descriptionKey: "about.sources.flyItalyAdsb.description",
    description:
      "Backup crowdsourced ADS-B positions feed. Flight data: FlyItalyADSB (flyitalyadsb.com), CC BY-SA 4.0.",
    host: "flyitalyadsb.com",
    href: "https://flyitalyadsb.com/",
    licenseLabel: "CC BY-SA 4.0",
    licenseHref: "https://creativecommons.org/licenses/by-sa/4.0/",
  },
  {
    glyph: "METAR",
    titleKey: "about.sources.aviationWeather.title",
    title: "Aviation Weather METAR",
    descriptionKey: "about.sources.aviationWeather.description",
    description:
      "Live observations and decoded sky conditions for each airport.",
    host: "aviationweather.gov",
    href: "https://aviationweather.gov/data/api/",
  },
  {
    glyph: "ICONS",
    titleKey: "about.sources.aircraftShapes.title",
    title: "AircraftShapesSVG",
    descriptionKey: "about.sources.aircraftShapes.description",
    description:
      "Top-view aircraft silhouettes by RexKramer1, used with attribution.",
    host: "github.com/RexKramer1",
    href: "https://github.com/RexKramer1/AircraftShapesSVG",
    licenseLabel: "GPL-3.0",
    licenseHref: "https://www.gnu.org/licenses/gpl-3.0.html",
  },
  {
    glyph: "PHOTO",
    titleKey: "about.sources.planespotters.title",
    title: "Planespotters.net",
    descriptionKey: "about.sources.planespotters.description",
    description:
      "Community aircraft photography matched by ICAO hex for preview cards.",
    host: "planespotters.net",
    href: "https://www.planespotters.net/",
  },
  {
    glyph: "WX",
    titleKey: "about.sources.openMeteo.title",
    title: "Open-Meteo Current Weather",
    descriptionKey: "about.sources.openMeteo.description",
    description:
      "Local temperature, wind, and conditions for the airport area.",
    host: "open-meteo.com",
    href: "https://open-meteo.com/",
  },
  {
    glyph: "DIR",
    titleKey: "about.sources.openAip.title",
    title: "OpenAIP",
    descriptionKey: "about.sources.openAip.description",
    description:
      "Airports, runways, frequencies, navaids, and airspace context.",
    host: "openaip.net",
    href: "https://www.openaip.net/",
    licenseLabel: "CC BY-NC 4.0",
    licenseHref: "https://creativecommons.org/licenses/by-nc/4.0/",
  },
  {
    glyph: "RWY",
    titleKey: "about.sources.ourAirportsRunways.title",
    title: "OurAirports Static Facilities",
    descriptionKey: "about.sources.ourAirportsRunways.description",
    description:
      "Runway thresholds, ATC frequencies, and navaid augmentation.",
    host: "ourairports.com",
    href: "https://ourairports.com/data/",
  },
  {
    glyph: "SPOT",
    titleKey: "about.sources.spotterGuide.title",
    title: "spotterguide.net",
    descriptionKey: "about.sources.spotterGuide.description",
    description:
      "Curated airport spotting locations for Watcher Mode.",
    host: "spotterguide.net",
    href: "https://www.spotterguide.net/",
  },
  {
    glyph: "WIKI",
    titleKey: "about.sources.wikipedia.title",
    title: "Wikipedia Summary",
    descriptionKey: "about.sources.wikipedia.description",
    description: "Short airport summaries for context cards.",
    host: "en.wikipedia.org",
    href: "https://en.wikipedia.org/api/rest_v1/",
  },
  {
    glyph: "MAP",
    titleKey: "about.sources.mapTiles.title",
    title: "OpenFreeMap · OpenStreetMap",
    descriptionKey: "about.sources.mapTiles.description",
    description:
      "Light and dark vector base maps built from OpenMapTiles and OpenStreetMap.",
    host: "openfreemap.org",
    href: "https://openfreemap.org/",
    licenseLabel: "ODbL",
    licenseHref: "https://www.openstreetmap.org/copyright",
  },
  {
    glyph: "VIDEO",
    titleKey: "about.sources.brandingVideo.title",
    title: "Mixkit Stock Video",
    descriptionKey: "about.sources.brandingVideo.description",
    description:
      "Aircraft branding footage processed from Mixkit airport and airplane stock video clips under the Mixkit Stock Video Free License.",
    host: "mixkit.co",
    href: "https://mixkit.co/free-stock-video/",
  },
];

export const ABOUT_REPOSITORY = {
  name: "orriduck / ADSBao",
  license: "MIT License",
  licenseKey: "about.mitLicense",
  href: "https://github.com/orriduck/ADSBao",
};
