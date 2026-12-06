# ADSBao

**Live:** [adsbao.dev](https://adsbao.dev)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/hero-dark.jpg" />
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/hero-light.jpg" />
  <img alt="ADSBao — Airport weather, airspace, and live ADS-B traffic on desktop and mobile" src="docs/assets/hero-light.jpg" width="100%" />
</picture>

ADSBao is an open-source React + TypeScript web application for **airport context, live nearby ADS-B aircraft visualization, and persistent flight tracking**. It pairs an interactive vector/aviation map with real-time weather, runway lighting, airspace layers, 3D aircraft models, and a mobile-friendly PWA experience.

> **Repository boundary:** This repository contains the browser application, its neutral same-origin API contract, and the thin Cloudflare Worker frontend shell (`cloudflare/worker.ts`). Backend data ingestion, upstream routing, D1/Durable Object storage, and operational configuration live in [`orriduck/adsbao-service`](https://github.com/orriduck/adsbao-service).

---

## Features

- **Live Airport Traffic & Smooth Motion** — Displays aircraft within an 80 NM radius around any searched airport or your current location, with kinematic interpolation, heading/altitude filtering, proximity alerts, and automatic background tab pausing + cross-tab sharing (`BroadcastChannel`).
- **3D Aircraft & Runway Lighting** — Renders interactive 3D aircraft models (with wingtip navigation lights and landing/taxi light beams), runway geometry, and sun-driven aircraft shadows with time-of-day lighting and METAR haze.
- **Aviation & Airport Context** — Surfaces live METAR and local weather, ATC frequencies, airspaces with altitude bands and sectional styling, navaids, and reporting points.
- **Persistent Flight Tracking** — Dedicated `/flight/:callsign` view with live focus telemetry, great-circle route arcs, surrounding traffic, nearby airports, and backend-persisted tracking runs that keep recording even after you close the browser.
- **Responsive & Installable PWA** — Desktop glass-surface panels and mobile bottom sheets, bilingual UI (English / 中文), configurable aviation units, and offline-ready static shell.

---

## Tech Stack & Architecture

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4, TanStack Query, MapLibre GL + Leaflet, Three.js / WebGL, GSAP
- **Edge Shell:** Cloudflare Workers Static Assets + Service Binding (`ADSBAO_BACKEND`) in [`cloudflare/worker.ts`](cloudflare/worker.ts)
- **Realtime Transport:** Stateless HTTP polling against same-origin `/api/*` endpoints backed by Cloudflare Edge Cache API, coordinated in the browser by [`TrafficPoller`](src/mechanisms/realtime/TrafficPoller.ts) (auto-pauses after 5 s when a tab is hidden; shares fresh frames across tabs via `BroadcastChannel`). Legacy `/ws` and `/events/*` endpoints are retired (`404`).

### Directory Structure (`src/`)

```text
src/
├── api/          # OOP HTTP clients (AirportApiClient, TrackingRunApiClient, ReverseGeocodeApiClient, aircraft/weather fetchers)
├── dao/          # OOP browser persistence (BaseStorageDao, map settings, unit & notification prefs, tracked flight metadata)
├── models/       # Pure domain models grouped by aircraft/, airport/, aviation/, weather/, notifications/, app/
├── mechanisms/   # Runtime subsystems: webgl/, canvas/, realtime/ (TrafficPoller), motion/, map/, pwa/, observability/
├── services/     # Domain services (AircraftFilterService, FlightTrackingService, ProximityAlertService)
├── providers/    # React context providers (i18n, TanStack Query, units, notifications, WebMCP)
├── hooks/        # React hooks (useAircraftPositions, useTrackedAircraft, useTrackingRun, map/airport hooks)
├── components/   # UI components grouped by airport/, aircraft/, flight/, map/, sidebar/, screens/, ui/
├── config/       # Traffic cadence, proxy paths, timeouts, and security headers
└── utils/        # Shared formatting, geometry, and HTTP utilities
```

---

## Running Locally

### Prerequisites

- **Node.js** 24+ and **pnpm**
- Optional (for live API data): sibling checkout of [`orriduck/adsbao-service`](https://github.com/orriduck/adsbao-service) at `../adsbao-service`

### 1. Install dependencies

```bash
pnpm install
```

### 2. Frontend only (UI work without backend)

```bash
pnpm dev
```

Vite starts on `http://localhost:5173`. Static screens and UI components render immediately; `/api/*` requests proxy to `http://127.0.0.1:8788` (configurable via `ADSBAO_API_PROXY_TARGET`).

### 3. Full stack (Frontend + local Cloudflare Worker backend)

Clone and start [`orriduck/adsbao-service`](https://github.com/orriduck/adsbao-service) on port `8788` in one terminal (see its README for local D1 migration & optional `.dev.vars` setup):

```bash
git clone https://github.com/orriduck/adsbao-service.git ../adsbao-service
cd ../adsbao-service
pnpm install
pnpm dev
```

In a second terminal, start the frontend:

```bash
cd ../ADSBao
pnpm dev
```

Or use the local launcher script to start/check both together:

```bash
pnpm debug:local:service
pnpm debug:local:status
```

> **Tip:** Prefer `pnpm dev` + local backend `pnpm dev` (`localhost:8788`) over `pnpm cloudflare:dev` when testing locally, because `wrangler.jsonc`'s `preview` environment uses a remote service binding (`remote: true`).

---

## Verification & Deployment

```bash
pnpm typecheck          # TypeScript check (tsc --noEmit)
pnpm test               # Unit & behavioral tests (tsx scripts/run-tests.ts)
pnpm lint               # ESLint across src/, scripts/, and Vite config
pnpm build              # Production Vite bundle -> dist/
pnpm cloudflare:check   # Production build + Wrangler dry-run for production & preview
```

Production deployments to `adsbao.dev` run automatically via GitHub Actions on pushes to `main` (`.github/workflows/deploy.yml`). See [`CLAUDE.md`](CLAUDE.md) for engineering conventions and [`docs/architecture.md`](docs/architecture.md) for the frontend/backend contract boundary.
