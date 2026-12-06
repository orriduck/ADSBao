# ADSBao — Agent Guide

## Instruction order

User instructions take priority. Read `AGENTS.md`, then this file. Read `DESIGN.md` before UI work and `PRODUCT.md` before changing product behavior or visual direction. Project documents override generic agent skills when they conflict.

## Architecture boundary

This repository is the 100% TypeScript Vite/React web application (`adsbao-frontend`). The companion `adsbao-service` repository (`adsbao-backend`) owns server-side aviation endpoints, D1 storage, Durable Objects (`ProviderCoordinatorDO`, `FlightDO`), upstream API coordination, and secrets.

- The Cloudflare Worker in `cloudflare/worker.ts` serves the built SPA as static assets and forwards `/api` and `/health` to `adsbao-backend` via the `ADSBAO_BACKEND` Service Binding.
- Live aircraft traffic uses same-origin HTTP polling (`TrafficPoller` in `src/mechanisms/realtime/`, `pollMs: 4_000` for airports and `10_000` for tracked flights, with hidden-tab backoff and `BroadcastChannel` tab sharing). Legacy `/ws` and `/events/*` SSE routes are retired and return `404`.
- Frontend source layers follow OOP separation:
  - `src/models/`: Pure data structures, normalization, and pure math/geometry helpers (no React, DOM, WebGL/Canvas, timers, or network I/O).
  - `src/mechanisms/`: Imperative runtime and rendering engines (`canvas/`, `webgl/`, `map/`, `motion/`, `realtime/`, `pwa/`).
  - `src/services/`: Stateful client domain orchestration (`AircraftFilterService`, `FlightTrackingService`, `ProximityAlertService`).
  - `src/hooks/`: Thin React lifecycle wiring connecting `services/` and `mechanisms/` to components.
  - `src/components/`: Declarative UI layout, presentation, and user interaction wiring (reuse `src/soft-surfaces.css` and `DESIGN.md` tokens; no direct `fetch`/retry logic or imperative rendering loops).
- Airport map preferences are stored in browser-local storage, not account or database state.

## Local development

Adopt existing servers instead of restarting them. The frontend runs on port `3000` and proxies `/api` and `/health` to the `adsbao-service` Cloudflare Worker running on port `8788`.

```bash
pnpm debug:local:status
```

| Change | Start / inspect | Required evidence |
| --- | --- | --- |
| UI-only | `pnpm debug:local` | Inspect the affected route in a real browser; check light/dark themes, responsive state, and `DESIGN.md`. |
| Client logic or model | `pnpm debug:local` | Focused behavioural tests plus browser review when user-visible. |
| API, proxy, or service contract | `pnpm debug:local:service` | `pnpm debug:local:status`, direct `/health`, focused contract test, and browser Network inspection. |
| Backend Worker (`adsbao-service`) | From backend repo: `pnpm cloudflare:check` and `pnpm dev` (port 8788) | Verify endpoint contracts through Vite and directly. |

## Product & testing constraints

- Route lookup and upstream ADS-B coordination live in `adsbao-service`; no browser-side provider selection, fallback, or credentials belong here.
- Keep inferred aircraft positions visible when useful to the map; expose the curated public provider name as provenance without leaking internal attempts, cooldowns, or raw upstream errors.
- Do not keep compatibility layers or tests for deleted architecture. Default to **behavioural and contract tests** (what a caller or user sees) rather than implementation-detail tests. Do not use TDD for visual-only adjustments; verify them directly in the browser.

## Validation & release

- For non-trivial changes, run `pnpm typecheck`, `pnpm test`, and `pnpm build` before merge.
- For deployed changes, verify `/health`, an SPA deep link (e.g. `/airport/KBOS`), affected `/api` routes, and the rendered page on `https://adsbao.dev`.
- Version bumps update `package.json` (`"version"`) according to the user's Chinese semver labels (`小版本` = patch, `中版本` = minor, `大版本` = major; docs/refactor-only = no bump).
