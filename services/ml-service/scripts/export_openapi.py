"""Write the ml-service OpenAPI document (no model weights needed).

python scripts/export_openapi.py > ../../docs/openapi/ml-service.json
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from app.config import Settings  # noqa: E402
from app.main import create_app  # noqa: E402

if __name__ == "__main__":
    app = create_app(Settings(model_auto_download=False), load_model=False)
    json.dump(app.openapi(), sys.stdout, indent=2, ensure_ascii=False)
    sys.stdout.write("\n")
