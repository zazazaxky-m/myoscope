"""CPU latency of the full pipeline (decode -> resample -> windows -> AST) for 10 s and 60 s.

    MODEL_DIR=/models python scripts/benchmark.py [--repeats 5]

Inputs are synthetic heart-like WAV files at 4 kHz (stethoscope) and 44.1 kHz (phone).
"""

from __future__ import annotations

import argparse
import io
import os
import platform
import statistics
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "tests" / "fixtures" / "synthetic"))

import soundfile as sf  # noqa: E402
import torch  # noqa: E402
from generate import heart_like  # noqa: E402

from app.audio import AudioLimits, decode_audio  # noqa: E402
from app.plugins import PluginContext  # noqa: E402
from app.plugins.ast_heart_sounds import AstHeartSoundsV1  # noqa: E402


def wav(duration: float, sr: int) -> bytes:
    buf = io.BytesIO()
    sf.write(buf, heart_like(duration=duration, sr=sr), sr, format="WAV", subtype="PCM_16")
    return buf.getvalue()


def cpu_model() -> str:
    try:
        for line in Path("/proc/cpuinfo").read_text().splitlines():
            if line.startswith("model name"):
                return line.split(":", 1)[1].strip()
    except OSError:
        pass
    return platform.processor() or "unknown"


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--repeats", type=int, default=5)
    args = parser.parse_args()

    threads = int(os.environ.get("TORCH_NUM_THREADS", "0"))
    if threads:
        torch.set_num_threads(threads)
    print(
        f"CPU: {cpu_model()} | visible cores: {os.cpu_count()} | "
        f"torch threads: {torch.get_num_threads()} | torch {torch.__version__}"
    )

    plugin = AstHeartSoundsV1(
        context=PluginContext(model_dir=Path(os.environ.get("MODEL_DIR", "/models")))
    )
    t0 = time.perf_counter()
    plugin.load()
    print(f"model load: {time.perf_counter() - t0:.2f} s (weights already on disk)")

    limits = AudioLimits()
    print(f"{'input':<22}{'windows':>8}{'median s':>10}{'min s':>8}{'max s':>8}")
    for duration in (10.0, 60.0):
        for sr in (4000, 44100):
            data = wav(duration, sr)
            # warm-up
            d = decode_audio(data, limits)
            result = plugin.predict(d.waveform, d.sample_rate)
            times = []
            for _ in range(args.repeats):
                start = time.perf_counter()
                d = decode_audio(data, limits)
                plugin.predict(d.waveform, d.sample_rate)
                times.append(time.perf_counter() - start)
            label = f"{duration:.0f} s @ {sr} Hz"
            print(
                f"{label:<22}{len(result.windows):>8}{statistics.median(times):>10.3f}"
                f"{min(times):>8.3f}{max(times):>8.3f}"
            )


if __name__ == "__main__":
    main()
