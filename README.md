# Event Hub

A small two-service application for listing and adding events.

```
 Browser ──HTTP──▶ client/ (events-web, :8080) ──HTTP/JSON──▶ server/ (events-api, :8082)
                   server-rendered HTML                        REST API + event store
                   exposed via LoadBalancer                    internal only (ClusterIP)
```

| Service | Folder    | Responsibility                                                                 |
| ------- | --------- | ------------------------------------------------------------------------------ |
| Web     | `client/` | Renders pages with Handlebars, handles the form, calls the API with a timeout |
| API     | `server/` | Validates and stores events, exposes a JSON REST API                           |

Both are Node.js (≥ 22.23.5) + Express 5 ES-module apps with no dev dependencies:
tests use Node's built-in test runner.

## Project layout

```
client/                     server/
  src/                        src/
    index.js     bootstrap      index.js     bootstrap
    app.js       app factory    app.js       app factory
    config.js    env parsing    config.js    env parsing
    httpServer.js graceful      httpServer.js graceful shutdown
                 shutdown       events/      validation + repository
    routes/      pages, health  routes/      events, health
    services/    API client     middleware/  request context, errors
    middleware/  request ctx,
                 errors, CSRF
  views/         Handlebars
  public/        static CSS
  test/                       test/
yamlfiles/        Kubernetes manifests
compose.yaml      local Docker setup
```

Each `app.js` only builds the Express app; `index.js` reads config, wires
dependencies and starts listening. That keeps the app testable in-process and
lets the event store and API client be swapped out.

## Running locally

### With Node

```bash
npm run install:all          # installs root tooling, server and client

# terminal 1
npm run dev --prefix server  # http://localhost:8082

# terminal 2
npm run dev --prefix client  # http://localhost:8080
```

Outside production the web app defaults `EVENTS_API_URL` to `http://localhost:8082`.

### With Docker

```bash
docker compose up --build    # http://localhost:8080
```

## Configuration

All configuration is via environment variables, validated at startup. An
invalid value stops the process with a clear error instead of misbehaving later.

**events-api (`server/`)**

| Variable              | Default | Description                                   |
| --------------------- | ------- | --------------------------------------------- |
| `PORT`                | `8082`  | Listen port                                   |
| `LOG_LEVEL`           | `info`  | `debug`, `info`, `warn`, `error` or `silent`  |
| `MAX_EVENTS`          | `500`   | Cap on stored events (protects memory)        |
| `SHUTDOWN_TIMEOUT_MS` | `10000` | Grace period for in-flight requests on SIGTERM |

**events-web (`client/`)**

| Variable                  | Default                                | Description                                              |
| ------------------------- | -------------------------------------- | -------------------------------------------------------- |
| `EVENTS_API_URL`          | `http://localhost:8082` (required in production) | Base URL of the events API              |
| `EVENTS_API_TIMEOUT_MS`   | `5000`                                 | Timeout for each API call                                |
| `PORT`                    | `8080`                                 | Listen port                                              |
| `LOG_LEVEL`               | `info`                                 | As above                                                 |
| `TRUST_PROXY_HOPS`        | `0`                                    | Reverse proxies in front of the app (for real client IPs) |
| `RATE_LIMIT_WINDOW_MS`    | `900000`                               | Rate-limit window (15 min)                               |
| `RATE_LIMIT_MAX_REQUESTS` | `300`                                  | Requests per IP per window                               |
| `RATE_LIMIT_MAX_WRITES`   | `20`                                   | Event submissions per IP per window                      |
| `SHUTDOWN_TIMEOUT_MS`     | `10000`                                | As above                                                 |

## API (events-api)

| Method & path      | Description                                            |
| ------------------ | ------------------------------------------------------ |
| `GET /events`      | `200 { events: Event[] }`                              |
| `GET /events/:id`  | `200 { event }` or `404`                               |
| `POST /events`     | JSON `{ title, description }` → `201 { event }` + `Location` |
| `GET /healthz`     | Liveness                                               |
| `GET /readyz`      | Readiness (`503` while shutting down)                  |
| `GET /version`     | `{ version }`                                          |

`Event` is `{ id, title, description, createdAt }`. Errors always look like
`{ error: { message, requestId, details? } }`. `details` lists field-level
validation errors on a `400`.

Validation: `title` is 1–100 characters on a single line, `description` is
1–1000 characters. Both are trimmed, control characters are rejected and
unknown fields are ignored. Request bodies are limited to 10 KB and must be
`application/json`.

## Testing and quality checks

```bash
npm test          # server + client tests (node:test)
npm run lint      # ESLint
npm run audit:all # npm audit for all three packages
```

CI (`.github/workflows/ci.yml`) runs lint, tests and `npm audit` on Node 22 and
24, then builds both images. Dependabot (`.github/dependabot.yml`) groups npm,
Docker base image and GitHub Actions updates into weekly PRs.

## Deploying to Kubernetes

```bash
kubectl apply -f yamlfiles/
```

Replace `vBUILDNUMBER` in `client.yaml` / `server.yaml` with your image tag.
The manifests include:

- `apps/v1` Deployments with readiness/liveness probes, resource requests and
  limits, a `preStop` delay and graceful shutdown.
- Pods that run as non-root with a read-only root filesystem, all Linux
  capabilities dropped, `RuntimeDefault` seccomp and no service-account token.
- `NetworkPolicy` rules: only the web pods can reach the API, the API has no
  outbound access, and the web pods can reach only the API and DNS. These need a
  cluster with network-policy enforcement (GKE Dataplane V2 or network policy enabled).

## Security

What's in place:

- **Input handling:** strict server-side validation, body-size limits,
  content-type checks, and only known fields are stored.
- **Output encoding:** all user content is HTML-escaped by Handlebars, with no
  triple-stash for user data. Tests cover the XSS cases.
- **Headers:** Helmet on both services, with a strict CSP on the web app (no
  inline scripts or styles, `frame-ancestors 'none'`).
- **Abuse protection:** per-IP rate limits (stricter for writes), a capped
  event store and HTTP server timeouts against slowloris.
- **Cross-site requests:** form posts flagged as cross-site by the browser
  (`Sec-Fetch-Site`) are rejected.
- **Error handling:** users and API callers never see stack traces, upstream
  hostnames or library messages. Details are logged with a request ID that is
  shown to the user and passed between services.
- **Logging:** structured JSON logs that never include request bodies or
  query strings.
- **Supply chain:** few runtime dependencies (express, helmet,
  express-handlebars, express-rate-limit), no dev dependencies in the
  services, base images pinned by digest, CI actions pinned by SHA, and npm
  removed from runtime images.

Known limitations (to address before real production use):

- **No authentication:** anyone who can reach the site can add events.
- **In-memory storage:** data is lost on restart and the API must run as a
  single replica. Implement the repository interface (`list`, `findById`,
  `create`) on top of a database to scale out.
- **Plain HTTP:** the public LoadBalancer serves port 80. Put an HTTPS Ingress
  or managed certificate in front, then set `TRUST_PROXY_HOPS=1` and turn on
  `upgrade-insecure-requests` in `client/src/app.js`.
- **Per-pod rate limits:** limits are kept in memory, so the effective limit is
  per pod. Use a shared store (for example Redis) for exact global limits.
