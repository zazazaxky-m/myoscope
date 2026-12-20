# Myoscope — developer commands. Everything runs in Docker; no host Python/Java/Node needed.
# up/down/logs/smoke arrive with docker-compose in phase 3.

ML_DIR          := services/ml-service
ML_TEST_IMAGE   := myoscope-ml-service:test
ML_IMAGE        := myoscope-ml-service:dev
ML_MODELS_VOL   := myoscope_ml-models

.PHONY: help test test-ml test-ml-fast ml-image ml-golden ml-bench openapi

help:
	@grep -E '^[a-zA-Z_-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  %-14s %s\n", $$1, $$2}'

test: test-ml ## Run every test suite

ml-image: ## Build the ml-service runtime image
	docker build --target runtime -t $(ML_IMAGE) $(ML_DIR)

test-ml: ## ml-service: ruff + all pytest tests, including the real-model golden test
	docker build --target test -t $(ML_TEST_IMAGE) $(ML_DIR)
	docker run --rm -e RUN_MODEL_TESTS=1 -v $(ML_MODELS_VOL):/models $(ML_TEST_IMAGE)

test-ml-fast: ## ml-service: ruff + tests that need no model weights
	docker build --target test -t $(ML_TEST_IMAGE) $(ML_DIR)
	docker run --rm $(ML_TEST_IMAGE)

ml-golden: ## ml-service: re-record golden output (only for intended changes)
	docker build --target test -t $(ML_TEST_IMAGE) $(ML_DIR)
	docker run --rm --user "$$(id -u):$$(id -g)" -v $(ML_MODELS_VOL):/models:ro \
		-v "$(CURDIR)/$(ML_DIR)/tests/golden:/app/tests/golden" $(ML_TEST_IMAGE) \
		python -I scripts/update_golden.py

ml-bench: ## ml-service: CPU latency for 10 s and 60 s recordings
	docker build --target test -t $(ML_TEST_IMAGE) $(ML_DIR)
	docker run --rm -v $(ML_MODELS_VOL):/models:ro $(ML_TEST_IMAGE) python -I scripts/benchmark.py

openapi: ## Export OpenAPI documents to docs/openapi/
	docker build --target test -t $(ML_TEST_IMAGE) $(ML_DIR)
	docker run --rm $(ML_TEST_IMAGE) python -I scripts/export_openapi.py > docs/openapi/ml-service.json
