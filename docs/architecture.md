# Architecture

ADSBao is split at the browser boundary:

```text
browser
  | same-origin /, /api, /events, /health
  v
adsbao-frontend Worker (cloudflare/worker.ts, Workers Static Assets)
  | static assets and SPA fallback stay public
  | /api, /events, /health go through the ADSBAO_BACKEND service binding
  v
private adsbao-backend Worker (adsbao-service repository)
  | endpoints, persistence, upstream integrations, credentials
```

The public repository owns React rendering, interaction, browser-local state,
and normalized browser contracts. The private service owns operational
behavior, persistence, upstream selection, and secrets. Do not move a service
concern into this repository or expose provider details to the browser.

## Browser routes

| Route | Owner | Notes |
| --- | --- | --- |
| `/` and application deep links | Static assets | Unknown application paths fall back to `index.html`. |
| `/api/...` | Private service via the Worker | Browser code uses the same origin. |
| `/events/...` | Private service via the Worker | Server-Sent Events; the Worker passes the body stream through untouched. |
| `/health` | Private service via the Worker | Suitable for bounded health checks. |
| `/runtime-env.js` | Worker | Public New Relic browser settings, served with `no-store`. |
| `/ws` | Worker/Vite rejection | Retired transport; intentionally returns 404 instead of SPA fallback. |

Nearby realtime uses the browser's native `EventSource` against `/events/...`.
When validating it, inspect live named frames in browser DevTools; a stream is
expected to stay open. It is not a WebSocket connection.

Airport map preferences are kept in browser `localStorage`. They are neither
an account setting nor a private-service persistence contract.

## Local-only diagnostics

Vite additionally proxies `/debug/...` to the private service during local
development. `pnpm debug:local:status` uses `/debug/channels` and
`/debug/tracking` to describe the local process state. The Worker intentionally
does not forward `/debug` in a deployed public host; it is not part of the
browser production contract.

## Deployment

`.github/workflows/deploy.yml` typechecks, tests and builds every push and pull
request, then deploys `main` with `wrangler deploy` using `wrangler.jsonc`. The
`preview` Wrangler environment (`pnpm cloudflare:deploy:preview`) binds to the
`adsbao-backend-preview` Worker. `pnpm cloudflare:dev` runs the Worker locally
on port 8787 with the variables in `.dev.vars.preview`.
