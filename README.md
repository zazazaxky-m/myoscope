# Myoscope

Server side of Myoscope, a digital-stethoscope heart-sound check: patients upload a recording,
the server analyses it with AI, doctors listen, verify and annotate on a web dashboard.

> Hasil AI adalah alat bantu, bukan diagnosis medis. Konsultasikan dengan dokter.
> The default model classifies heart sounds as normal / abnormal / poor quality. It does **not**
> detect heart attacks (myocardial infarction).

## Run it

Requirements: Docker with Compose v2. `make smoke` also needs `curl` and `jq`.

```bash
make env     # creates .env with random secrets (edit it if needed)
make up      # builds and starts everything; the first start downloads the model (~345 MB)
make ps      # wait until every service is healthy
make smoke   # end-to-end check through the gateway
make down
```

Everything is served through the gateway at <http://127.0.0.1:8080>:

| Path | What |
|---|---|
| `/` | web app (placeholder until phase 4) |
| `/api/v1/auth/...` | accounts and tokens — docs at `/api/v1/auth/docs/ui` |
| `/api/v1/...` | recordings and AI results — docs at `/api/v1/docs/ui` |

The first admin account is created from `INITIAL_ADMIN_EMAIL` / `INITIAL_ADMIN_PASSWORD` in `.env`.

## Tests

```bash
make test    # ml-service (pytest), auth-service and detection-service (JUnit + Testcontainers)
```

## Documentation

- [`services/ml-service/README.md`](services/ml-service/README.md): AI service, model plugins, measurements
