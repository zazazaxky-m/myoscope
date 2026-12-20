#!/usr/bin/env bash
# End-to-end smoke test of the whole stack, through the gateway only.
#
#   scripts/smoke_test.sh              # build + start the stack, wait until healthy, test
#   SMOKE_SKIP_UP=1 scripts/smoke_test.sh   # test an already running stack
#
# Needs: docker (compose v2), curl, jq, sha256sum. Creates .env with random secrets if missing.
# The first start downloads the model weights (~345 MB), so waiting may take several minutes.
set -euo pipefail
cd "$(dirname "$0")/.."

TIMEOUT="${SMOKE_TIMEOUT:-900}"
FIXTURE="services/ml-service/tests/fixtures/synthetic/heart_like_4khz_12s.wav"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

pass() { printf '  \033[32mok\033[0m   %s\n' "$*"; }
fail() { printf '  \033[31mFAIL\033[0m %s\n' "$*" >&2; exit 1; }
step() { printf '\n== %s\n' "$*"; }
envval() { grep -E "^$1=" .env | tail -1 | cut -d= -f2-; }

for tool in docker curl jq sha256sum; do
  command -v "$tool" >/dev/null || fail "missing tool: $tool"
done
[[ -f .env ]] || scripts/init_env.sh

PORT="$(envval GATEWAY_PORT)"; PORT="${PORT:-8080}"
BASE="http://127.0.0.1:${PORT}"
ADMIN_EMAIL="$(envval INITIAL_ADMIN_EMAIL)"
ADMIN_PASSWORD="$(envval INITIAL_ADMIN_PASSWORD)"
[[ -n "$ADMIN_EMAIL" && -n "$ADMIN_PASSWORD" ]] || fail "INITIAL_ADMIN_EMAIL/PASSWORD must be set in .env"

# http METHOD URL [curl args...] -> prints status, body in $WORK/body
http() {
  local method="$1" url="$2"; shift 2
  curl -sS -o "$WORK/body" -D "$WORK/headers" -w '%{http_code}' -X "$method" "$url" "$@"
}
json() { jq -r "$1" "$WORK/body"; }
expect() { # expect STATUS ACTUAL WHAT
  [[ "$2" == "$1" ]] || fail "$3: expected HTTP $1, got $2 — $(head -c 400 "$WORK/body")"
  pass "$3 (HTTP $2)"
}

# ------------------------------------------------------------------------------------ start
if [[ "${SMOKE_SKIP_UP:-0}" != "1" ]]; then
  step "docker compose up -d --build"
  docker compose up -d --build
fi

step "waiting for every service to be healthy (timeout ${TIMEOUT}s)"
SERVICES=(postgres seaweedfs ml-service auth-service detection-service frontend gateway)
deadline=$((SECONDS + TIMEOUT))
while :; do
  ps_json="$(docker compose ps --all --format json)"
  unhealthy=()
  for s in "${SERVICES[@]}"; do
    h="$(jq -rs --arg s "$s" '[.[] | (if type == "array" then .[] else . end) | select(.Service == $s)][0].Health // "missing"' <<<"$ps_json")"
    [[ "$h" == "healthy" ]] || unhealthy+=("$s:$h")
  done
  ((${#unhealthy[@]} == 0)) && break
  ((SECONDS < deadline)) || { docker compose ps; fail "not healthy in time: ${unhealthy[*]}"; }
  printf '  waiting: %s\n' "${unhealthy[*]}"
  sleep 10
done
pass "all ${#SERVICES[@]} services healthy"

# ------------------------------------------------------------------------------------ exposure
step "network exposure"
published="$(docker compose ps --format json | jq -rs '[.[] | (if type == "array" then .[] else . end) | select((.Publishers // []) | map(select(.PublishedPort > 0)) | length > 0) | .Service] | unique | join(",")')"
[[ "$published" == "gateway" ]] || fail "only the gateway may publish ports, found: $published"
pass "only the gateway publishes a port"
if docker compose exec -T gateway wget -qO- -T 3 http://ml-service:8000/health >/dev/null 2>&1; then
  fail "the gateway can reach ml-service"
fi
pass "ml-service is unreachable from the gateway network"
if docker compose exec -T gateway wget -qO- -T 3 http://postgres:5432 >/dev/null 2>&1; then
  fail "the gateway can reach postgres"
fi
pass "postgres is unreachable from the gateway network"

code="$(http GET "$BASE/healthz")"; expect 200 "$code" "gateway /healthz"
code="$(http GET "$BASE/")"; expect 200 "$code" "web app at /"
for h in "x-content-type-options: nosniff" "x-frame-options: deny" "content-security-policy:" "referrer-policy: no-referrer" "x-request-id:"; do
  grep -qi "^$h" "$WORK/headers" || fail "missing security header: $h"
done
pass "security headers present"

# ------------------------------------------------------------------------------------ patient
step "patient: register, login, upload"
PATIENT_EMAIL="smoke-$(date +%s)-$RANDOM@example.test"
PATIENT_PASSWORD="Smoke-Jantung-$RANDOM-2026"
code="$(http POST "$BASE/api/v1/auth/register" -H 'Content-Type: application/json' --data-binary @- <<JSON
{"email":"$PATIENT_EMAIL","password":"$PATIENT_PASSWORD","full_name":"Pasien Smoke Test",
 "consents":{"health_data_processing":true,"research_participation":false}}
JSON
)"
expect 201 "$code" "register patient"
PATIENT_ID="$(json .id)"

login() { # login EMAIL PASSWORD -> access token
  local c
  c="$(http POST "$BASE/api/v1/auth/login" -H 'Content-Type: application/json' \
       --data-binary "{\"email\":\"$1\",\"password\":\"$2\"}")"
  [[ "$c" == 200 ]] || fail "login $1: HTTP $c — $(head -c 300 "$WORK/body")"
  json .access_token
}
PATIENT_TOKEN="$(login "$PATIENT_EMAIL" "$PATIENT_PASSWORD")"
pass "patient login"

code="$(http POST "$BASE/api/v1/detections" -H "Authorization: Bearer $PATIENT_TOKEN" -F "file=@$FIXTURE;type=audio/wav")"
expect 201 "$code" "upload WAV (12 s, 4 kHz)"
DETECTION_ID="$(json .id)"
status="$(json .status)"
deadline=$((SECONDS + 180))
while [[ "$status" == "pending" ]]; do
  ((SECONDS < deadline)) || fail "detection still pending after 180 s"
  printf '  pending (AI busy or loading), retrying...\n'
  sleep 5
  http GET "$BASE/api/v1/detections/$DETECTION_ID" -H "Authorization: Bearer $PATIENT_TOKEN" >/dev/null
  status="$(json .status)"
done
[[ "$status" == "completed" ]] || fail "detection status: $status ($(json .failure_code))"
label="$(json .prediction.label)"
model="$(json .prediction.model_name)"
[[ "$label" =~ ^(normal|abnormal|poor_quality)$ ]] || fail "unexpected label: $label"
[[ "$model" == "ast-heart-sounds-v1" ]] || fail "unexpected model: $model"
pass "AI result: label=$label model=$model p=$(jq -c .prediction.probabilities "$WORK/body")"

code="$(http GET "$BASE/api/v1/detections/$DETECTION_ID" -H "Authorization: Bearer $PATIENT_TOKEN")"
expect 200 "$code" "patient sees own detection"
AUDIO_URL="$(json .audio_url)"
curl -sS -o "$WORK/audio" -w '%{http_code}' "$AUDIO_URL" >"$WORK/audio_status"
[[ "$(cat "$WORK/audio_status")" == 200 ]] || fail "presigned audio via gateway: HTTP $(cat "$WORK/audio_status") ($AUDIO_URL)"
[[ "$(sha256sum <"$WORK/audio" | cut -d' ' -f1)" == "$(sha256sum <"$FIXTURE" | cut -d' ' -f1)" ]] || fail "audio differs from upload"
pass "presigned audio URL returns the exact uploaded file"
code="$(curl -sS -o /dev/null -w '%{http_code}' "${AUDIO_URL%%\?*}")"
[[ "$code" == 403 ]] || fail "unsigned audio URL: expected 403, got $code"
pass "unsigned audio URL is refused (HTTP 403)"

# ------------------------------------------------------------------------------------ doctor
step "doctor: verify the detection"
ADMIN_TOKEN="$(login "$ADMIN_EMAIL" "$ADMIN_PASSWORD")"
pass "admin login"
DOCTOR_EMAIL="smoke-doctor-$(date +%s)-$RANDOM@example.test"
DOCTOR_PASSWORD="Smoke-Dokter-$RANDOM-2026"
code="$(http POST "$BASE/api/v1/auth/admin/doctors" -H "Authorization: Bearer $ADMIN_TOKEN" \
        -H 'Content-Type: application/json' \
        --data-binary "{\"email\":\"$DOCTOR_EMAIL\",\"password\":\"$DOCTOR_PASSWORD\",\"full_name\":\"dr. Smoke Test\"}")"
expect 201 "$code" "admin creates doctor"
DOCTOR_TOKEN="$(login "$DOCTOR_EMAIL" "$DOCTOR_PASSWORD")"
pass "doctor login"

code="$(http GET "$BASE/api/v1/detections?verification_status=unverified&patient_id=$PATIENT_ID" -H "Authorization: Bearer $DOCTOR_TOKEN")"
expect 200 "$code" "doctor lists unverified detections"
[[ "$(json '.items[0].id')" == "$DETECTION_ID" ]] || fail "detection not in the doctor's unverified list"
code="$(http PATCH "$BASE/api/v1/detections/$DETECTION_ID" -H "Authorization: Bearer $DOCTOR_TOKEN" \
        -H 'Content-Type: application/json' \
        --data-binary "{\"verification_status\":\"verified\",\"doctor_label\":\"$label\",\"doctor_note\":\"Smoke test: hasil diperiksa.\"}")"
expect 200 "$code" "doctor verifies with a note"
[[ "$(json .verification.status)" == verified ]] || fail "verification not stored"
code="$(http GET "$BASE/api/v1/detections/$DETECTION_ID" -H "Authorization: Bearer $PATIENT_TOKEN")"
[[ "$(json .verification.status)" == verified && "$(json .doctor_note.text)" == "Smoke test: hasil diperiksa." ]] \
  || fail "patient does not see the verification"
pass "patient sees verification and note"

# ------------------------------------------------------------------------------------ access control
step "access control and limits"
code="$(http PATCH "$BASE/api/v1/detections/$DETECTION_ID" -H "Authorization: Bearer $PATIENT_TOKEN" \
        -H 'Content-Type: application/json' --data-binary '{"verification_status":"verified"}')"
expect 403 "$code" "patient cannot verify"
OTHER_EMAIL="smoke-other-$(date +%s)-$RANDOM@example.test"
code="$(http POST "$BASE/api/v1/auth/register" -H 'Content-Type: application/json' --data-binary \
  "{\"email\":\"$OTHER_EMAIL\",\"password\":\"$PATIENT_PASSWORD\",\"full_name\":\"Pasien Lain\",\"consents\":{\"health_data_processing\":true}}")"
expect 201 "$code" "register a second patient"
OTHER_TOKEN="$(login "$OTHER_EMAIL" "$PATIENT_PASSWORD")"
code="$(http GET "$BASE/api/v1/detections/$DETECTION_ID" -H "Authorization: Bearer $OTHER_TOKEN")"
expect 404 "$code" "another patient cannot see the detection"
code="$(http GET "$BASE/api/v1/detections")"
expect 401 "$code" "no token"

head -c $((22 * 1024 * 1024)) /dev/zero >"$WORK/big.wav"
code="$(http POST "$BASE/api/v1/detections" -H "Authorization: Bearer $PATIENT_TOKEN" -F "file=@$WORK/big.wav;type=audio/wav")"
expect 413 "$code" "gateway rejects uploads over the size limit"

code="$(http GET "$BASE/api/v1/docs/openapi.json")"; expect 200 "$code" "detection-service OpenAPI through the gateway"
code="$(http GET "$BASE/api/v1/auth/docs/openapi.json")"; expect 200 "$code" "auth-service OpenAPI through the gateway"

# Last, because it exhausts this IP's login budget for a minute.
got429=0
for _ in $(seq 1 40); do
  c="$(curl -sS -o /dev/null -w '%{http_code}' -X POST "$BASE/api/v1/auth/login" -H 'Content-Type: application/json' \
       --data-binary '{"email":"nobody@example.test","password":"wrong-password-123"}')"
  [[ "$c" == 429 ]] && { got429=1; break; }
done
((got429 == 1)) || fail "login rate limit did not trigger"
pass "login rate limit returns HTTP 429"

printf '\n\033[32mSMOKE TEST PASSED\033[0m\n'
