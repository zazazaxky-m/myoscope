"""Record the golden output of ast-heart-sounds-v1 for the synthetic fixture.

Only run this when a change in output is intended (e.g. a deliberate preprocessing change),
and say so in the commit message.

    MODEL_DIR=/models python scripts/update_golden.py
"""

from __future__ import annotations

import dataclasses
import json
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from app.audio import decode_audio  # noqa: E402
from app.plugins import PluginContext  # noqa: E402
from app.plugins.ast_heart_sounds import REVISION, AstHeartSoundsV1  # noqa: E402

FIXTURE = ROOT / "tests" / "fixtures" / "synthetic" / "heart_like_4khz_12s.wav"
GOLDEN = ROOT / "tests" / "golden" / "ast-heart-sounds-v1.json"


def main() -> None:
    plugin = AstHeartSoundsV1(
        context=PluginContext(model_dir=Path(os.environ.get("MODEL_DIR", "/models")))
    )
    plugin.load()
    decoded = decode_audio(FIXTURE.read_bytes())
    result = plugin.predict(decoded.waveform, decoded.sample_rate)
    payload = {
        "fixture": FIXTURE.name,
        "model_name": plugin.name,
        "model_version": plugin.version,
        "model_revision": REVISION,
        "label": result.label,
        "probabilities": result.probabilities,
        "windows": [dataclasses.asdict(w) for w in result.windows],
    }
    GOLDEN.parent.mkdir(parents=True, exist_ok=True)
    GOLDEN.write_text(json.dumps(payload, indent=2) + "\n")
    print(json.dumps(payload, indent=2))


if __name__ == "__main__":
    main()
