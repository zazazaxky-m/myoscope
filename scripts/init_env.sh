#!/usr/bin/env bash
# Creates .env from .env.example with random secrets (every "change-me-..." value).
# Never overwrites an existing .env.
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ -f .env ]]; then
  echo ".env already exists; leaving it unchanged."
  exit 0
fi
python3 - <<'PY'
import re, secrets
from pathlib import Path
out = []
for line in Path(".env.example").read_text().splitlines():
    m = re.match(r"^([A-Z0-9_]+)=change-me-.*$", line)
    out.append(f"{m.group(1)}={secrets.token_urlsafe(24)}" if m else line)
Path(".env").write_text("\n".join(out) + "\n")
PY
chmod 600 .env
echo "Created .env with random secrets (initial admin: $(grep '^INITIAL_ADMIN_EMAIL=' .env | cut -d= -f2-), password in .env)."
