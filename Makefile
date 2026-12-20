# Myoscope — developer commands. Everything runs in Docker; no host Python/Java/Node needed.
# Stack: make up / down / logs / smoke. First time: make env (creates .env with random secrets).

ML_DIR          := services/ml-service
ML_TEST_IMAGE   := myoscope-ml-service:test
ML_IMAGE        := myoscope-ml-service:dev
ML_MODELS_VOL   := myoscope_ml-models
SCRATCH         := $(CURDIR)/.build
# Testcontainers in a container: host network + the Docker socket.
JAVA_TEST_RUN   := docker run --rm --network host -v /var/run/docker.sock:/var/run/docker.sock

.PHONY: help env up down logs ps smoke test test-ml test-ml-fast test-auth test-detection test-frontend images ml-image ml-golden ml-bench openapi

help:
	@grep -E '^[a-zA-Z_-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  %-14s %s\n", $$1, $$2}'

env: ## Create .env from .env.example with random secrets (never overwrites)
	scripts/init_env.sh

up: env ## Build and start the whole stack (docker compose up -d --build)
	docker compose up -d --build

down: ## Stop the stack (volumes are kept)
	docker compose down

logs: ## Follow the logs of all services
	docker compose logs -f --tail=100

ps: ## Show service status and health
	docker compose ps

smoke: env ## End-to-end smoke test through the gateway (starts the stack if needed)
	scripts/smoke_test.sh

test: test-ml test-auth test-detection test-frontend ## Run every test suite

ml-image: ## Build the ml-service runtime image
	docker build --target runtime -t $(ML_IMAGE) $(ML_DIR)

test-ml: ## ml-service: ruff + all pytest tests, including the real-model golden test
	docker build --target test -t $(ML_TEST_IMAGE) $(ML_DIR)
	docker run --rm -e RUN_MODEL_TESTS=1 -v $(ML_MODELS_VOL):/models $(ML_TEST_IMAGE)

test-ml-fast: ## ml-service: ruff + tests that need no model weights
	docker build --target test -t $(ML_TEST_IMAGE) $(ML_DIR)
	docker run --rm $(ML_TEST_IMAGE)

test-auth: ## auth-service: Maven verify (JUnit + Testcontainers PostgreSQL)
	docker build --target test -t myoscope-auth-service:test services/auth-service
	$(JAVA_TEST_RUN) myoscope-auth-service:test

test-detection: ## detection-service: Maven verify (Testcontainers PostgreSQL + SeaweedFS, ffmpeg)
	docker build --target test -t myoscope-detection-service:test services/detection-service
	$(JAVA_TEST_RUN) myoscope-detection-service:test

test-frontend: ## frontend: ESLint + TypeScript + Vitest (Testing Library, axe-core) in Node 26
	docker build --target test -t myoscope-frontend:test services/frontend
	docker run --rm myoscope-frontend:test

images: ml-image ## Build all runtime images
	docker build --target runtime -t myoscope-auth-service:dev services/auth-service
	docker build --target runtime -t myoscope-detection-service:dev services/detection-service
	docker build --target runtime -t myoscope-frontend:dev services/frontend

ml-golden: ## ml-service: re-record golden output (only for intended changes)
	docker build --target test -t $(ML_TEST_IMAGE) $(ML_DIR)
	docker run --rm --user "$$(id -u):$$(id -g)" -v $(ML_MODELS_VOL):/models:ro \
		-v "$(CURDIR)/$(ML_DIR)/tests/golden:/app/tests/golden" $(ML_TEST_IMAGE) \
		python -I scripts/update_golden.py

ml-bench: ## ml-service: CPU latency for 10 s and 60 s recordings
	docker build --target test -t $(ML_TEST_IMAGE) $(ML_DIR)
	docker run --rm -v $(ML_MODELS_VOL):/models:ro $(ML_TEST_IMAGE) python -I scripts/benchmark.py

openapi: ## Export OpenAPI documents of all services to docs/openapi/
	mkdir -p docs/openapi
	docker build --target test -t $(ML_TEST_IMAGE) $(ML_DIR)
	docker run --rm $(ML_TEST_IMAGE) python -I scripts/export_openapi.py > docs/openapi/ml-service.json
	mkdir -p $(SCRATCH)
	for s in auth detection; do \
	  docker build --target test -t myoscope-$$s-service:test services/$$s-service && \
	  $(JAVA_TEST_RUN) -v $(SCRATCH):/out myoscope-$$s-service:test \
	    sh -c 'mvn -B -q verify -Dtest="*Docs*,OpenApi*" -Dsurefire.failIfNoSpecifiedTests=false && cp target/openapi/*.json /out/' \
	  || exit 1; \
	done
	cp $(SCRATCH)/auth-service.json $(SCRATCH)/detection-service.json docs/openapi/
