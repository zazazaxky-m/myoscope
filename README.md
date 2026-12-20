# Myoscope

[![CI](https://github.com/zazazaxky-m/myoscope/actions/workflows/ci.yml/badge.svg)](https://github.com/zazazaxky-m/myoscope/actions/workflows/ci.yml)

Server side of Myoscope, a digital-stethoscope heart-sound check: patients upload a recording,
the server analyses it with AI, doctors listen, verify and annotate on a web dashboard.

> Hasil AI adalah alat bantu, bukan diagnosis medis. Konsultasikan dengan dokter.
> The default model classifies heart sounds as normal / abnormal / poor quality. It does **not**
> detect heart attacks (myocardial infarction).

## Services

| Service | Stack | Role |
|---|---|---|
| `gateway` | Nginx | The only published port: web app, `/api/v1/*`, signed audio links; rate limits, CSP |
| `frontend` | React, Vite, Tailwind CSS (Node 26) | Web app for patients, doctors and admins |
| `auth-service` | Spring Boot, Java 25, PostgreSQL | Accounts, consent records, JWT (RS256) and rotating refresh tokens |
| `detection-service` | Spring Boot, Java 25, PostgreSQL, S3 | Uploads, audio validation (ffprobe/ffmpeg), AI results, doctor review, audit log |
| `ml-service` | Python, FastAPI, PyTorch (CPU) | Model plugins; internal network only |
| `postgres`, `seaweedfs` | PostgreSQL 16, SeaweedFS (S3 API) | One database per service; audio storage |

Default model: [`Vladimirlv/ast-finetuned-audioset-10-10-0.4593-heart-sounds`](https://huggingface.co/Vladimirlv/ast-finetuned-audioset-10-10-0.4593-heart-sounds)
(BSD-3-Clause), pinned to a revision; weights are downloaded on first start and checksum-verified, never committed.
Another model can be plugged in through `ACTIVE_MODEL`.

## Run it

Requirements: Docker with Compose v2. `make smoke` also needs `curl` and `jq`.

```bash
make env     # creates .env with random secrets (edit it if needed)
make up      # builds and starts everything; the first start downloads the model (~345 MB)
make ps      # wait until every service is healthy
make smoke   # end-to-end check through the gateway
make down
```

Everything is served through the gateway at <http://localhost:8080>. Open the app at exactly the
host in `S3_PUBLIC_ENDPOINT` (default `http://localhost:8080`): audio links are signed for that host,
so on `127.0.0.1` the player cannot load recordings.

| Path | What |
|---|---|
| `/` | web app: patients (`/pasien`), doctors (`/dokter`), admins (`/admin`) |
| `/api/v1/auth/...` | accounts and tokens — Swagger UI at `/api/v1/auth/docs/ui` |
| `/api/v1/...` | recordings and AI results — Swagger UI at `/api/v1/docs/ui` |

The first admin account is created from `INITIAL_ADMIN_EMAIL` / `INITIAL_ADMIN_PASSWORD` in `.env`.
OpenAPI documents are served at `/api/v1/auth/docs/openapi.json` and `/api/v1/docs/openapi.json`;
`make openapi` exports all three (including the internal ml-service) to `docs/openapi/`.

## Deploy

Run the same stack behind a reverse proxy that terminates HTTPS. In `.env`:

| Variable | Production value |
|---|---|
| `GATEWAY_BIND` / `GATEWAY_PORT` | `127.0.0.1` and a free port; only the reverse proxy reaches the gateway |
| `S3_PUBLIC_ENDPOINT` | `https://<your domain>` (audio links are signed for this host) |
| `TRUSTED_PROXY_CIDRS` | subnet of the `myoscope_edge` Docker network, so rate limits see real visitors |
| `GATEWAY_HSTS` | `max-age=31536000` |
| `REFRESH_COOKIE_SECURE` | `true` |
| `API_DOCS_ENABLED` | `false` to hide Swagger UI |
| `PRIVACY_CONTACT` | contact for privacy requests (rebuild the frontend after changing it) |

The proxy must keep the `Host` header and send the visitor address in `X-Forwarded-For`. Caddy example:

```caddyfile
myoscope.example.org {
	reverse_proxy 127.0.0.1:8180 {
		header_up X-Forwarded-For {client_ip}
	}
}
```

Update: copy the new code over the old checkout (keep `.env` and the volumes) and run
`docker compose up -d --build`. Database migrations run on start.

## Tests

```bash
make test             # everything below
make test-ml          # ml-service: ruff + pytest, incl. a golden test with the real model
make test-auth        # auth-service: Maven verify (JUnit + Testcontainers PostgreSQL)
make test-detection   # detection-service: Maven verify (Testcontainers PostgreSQL + SeaweedFS)
make test-frontend    # web app: ESLint + TypeScript + Vitest (Testing Library, axe-core)
```

Tests run inside containers, so they use the same Java, Python and Node versions as production.

## Privacy and security

- Passwords: Argon2id. Access tokens live 15 minutes; refresh tokens rotate, reuse revokes the session.
- Patients see only their own recordings; doctors see all patients; admins manage accounts and can read
  recordings without reviewing them.
- Audio is only reachable through short-lived signed links issued after an access check.
- Every view or change of a recording is written to an audit log. Logs never contain audio, names,
  e-mail addresses or tokens.
