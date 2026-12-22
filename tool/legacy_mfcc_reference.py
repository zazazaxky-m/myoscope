"""Independent NumPy reference of the legacy Myoscope preprocessing.

Reproduces TarsosDSP 2.4 (Dec 2016) MFCC as used by RecorderViewModel.kt:
frame 2048, hop 1024, Hamming, 128 mel filters 300-3000 Hz, 13 coeffs,
skip coeff 0, collect 532, z-score (population or sample std), clip +-4.
Includes the 2.4 filter-bank indexing (centerFrequencies[i-1] = ...).
Also reproduces the LiveMonitor.kt filter the legacy app applied before
recording, in 32-bit float.

Usage: python -I tool/legacy_mfcc_reference.py <model.tflite> <out_dir>
"""
import json
import math
import sys
import wave

import numpy as np

f32 = np.float32
SR, N, HOP, NMEL, NCEP, FEATS, CLIP = 16000, 2048, 1024, 128, 13, 532, 4.0


def jround(x):  # Java Math.round(float)
    return int(math.floor(float(x) + 0.5))


def freq_to_mel(f):
    return f32(2595 * (math.log(1 + f32(f) / 700) / math.log(10)))


def inverse_mel(x):
    return f32(700 * (math.pow(10, x / 2595) - 1))


def centers_2_4():
    lo = f32(max(300.0, 25.0))
    hi = f32(min(3000.0, SR / 2))
    c = [0] * (NMEL + 2)
    c[0] = jround(f32(f32(lo / f32(SR)) * N))
    c[-1] = N // 2
    m0, m1 = float(freq_to_mel(lo)), float(freq_to_mel(hi))
    factor = f32((m1 - m0) / (NMEL + 1))
    for i in range(1, NMEL + 1):
        fc = f32(f32(inverse_mel(m0 + float(factor) * i) / f32(SR)) * N)
        c[i - 1] = jround(fc)  # TarsosDSP 2.4 behaviour
    return c


def magnitude_spectrum(frame):
    n = np.arange(N)
    window = (0.54 - 0.46 * np.cos(f32(2 * math.pi) * n / (N - 1))).astype(f32)
    x = (frame.astype(f32) * window).astype(np.float64)
    spec = np.fft.rfft(x)
    mod = np.abs(spec[: N // 2]).copy()
    # JTransforms realForward packs Re[N/2] into slot 1, so modulus(0)
    # mixes the DC and Nyquist bins.
    mod[0] = math.sqrt(spec[0].real ** 2 + spec[N // 2].real ** 2)
    out = np.empty(N)
    out[: N // 2] = mod
    out[N // 2:] = mod[::-1]
    return out


def mel_filter(bins, c):
    fb = []
    for k in range(1, NMEL + 1):
        den = c[k] - c[k - 1] + 1
        num1 = sum(bins[i] * (i - c[k - 1] + 1) for i in range(c[k - 1], c[k] + 1))
        num1 = num1 / den
        den2 = c[k + 1] - c[k] + 1
        num2 = sum(bins[i] * (1 - ((i - c[k]) / den2)) for i in range(c[k] + 1, c[k + 1] + 1))
        fb.append(num1 + num2)
    return np.array(fb)


def mfcc_frame(frame, c):
    fb = mel_filter(magnitude_spectrum(frame), c)
    with np.errstate(divide="ignore"):
        f = np.log(np.where(fb == 0, 0.0, fb))
    f = np.maximum(f, -50)
    j = np.arange(NMEL)
    return np.array([np.sum(f * np.cos(math.pi * i / NMEL * (j + 0.5))) for i in range(NCEP)])


def features(samples, c, std_kind):
    collected = []
    start = 0
    while len(collected) < FEATS:
        frame = samples[start:start + N]
        assert len(frame) == N, "recording too short"
        coeffs = mfcc_frame(frame, c)
        for v in coeffs[1:]:
            if len(collected) < FEATS:
                collected.append(float(f32(v)))
        start += HOP
    a = np.array(collected, dtype=np.float64)
    mean = a.mean()
    if std_kind == "population":
        var = np.mean((a - mean) ** 2)
        std = 1.0 if var < 1e-6 else math.sqrt(var)
    else:
        std = a.std(ddof=1)
        std = 1.0 if std < 1e-6 else std
    return np.clip((a - mean) / std, -CLIP, CLIP).astype(f32), collected


def legacy_filter(pcm):
    one, two = f32(1), f32(2)
    pi, dt = f32(math.pi), one / f32(SR)
    rc_low, rc_high = one / (two * pi * f32(100)), one / (two * pi * f32(25))
    a_low, a_high = dt / (rc_low + dt), rc_high / (rc_high + dt)
    knee, keep, take, full = f32(0.6), f32(0.85), f32(0.15), f32(32767)
    lp1 = hp1 = in1 = lp2 = hp2 = in2 = f32(0)
    prev = 0
    out = np.empty(len(pcm), dtype="<i2")
    for n, s in enumerate(pcm):
        lp1 = lp1 + a_low * (f32(s) - lp1)
        hp1 = a_high * (hp1 + lp1 - in1)
        in1 = lp1
        lp2 = lp2 + a_low * (hp1 - lp2)
        hp2 = a_high * (hp2 + lp2 - in2)
        in2 = lp2
        x = f32(max(-32768, min(32767, int(hp2 * two)))) * f32(8) / full
        if abs(x) > knee:
            k = knee if x > 0 else -knee
            x = k + (x - k) / (one + (x - k) * (x - k))
        prev = int(f32(prev) * keep + f32(int(x * full)) * take)
        out[n] = max(-32768, min(32767, prev))
    return out


def main():
    model_path, out_dir = sys.argv[1], sys.argv[2]
    rng = np.random.RandomState(42)
    t = np.arange(int(SR * 3.2)) / SR
    sig = (0.30 * np.sin(2 * math.pi * 60 * t) + 0.20 * np.sin(2 * math.pi * 410 * t)
           + 0.10 * np.sin(2 * math.pi * 1250 * t) + 0.05 * rng.randn(len(t)))
    pcm = np.clip(np.round(sig * 32767 * 0.5), -32768, 32767).astype("<i2")
    with wave.open(f"{out_dir}/legacy_mfcc_vector.wav", "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())

    samples = pcm.astype(np.float64) / 32767.0
    c = centers_2_4()
    pop, raw = features(samples, c, "population")
    smp, _ = features(samples, c, "sample")

    filtered = legacy_filter(pcm)
    fpop, _ = features(filtered.astype(np.float64) / 32767.0, c, "population")

    from ai_edge_litert.interpreter import Interpreter
    it = Interpreter(model_path=model_path)
    it.allocate_tensors()
    def run(x):
        it.set_tensor(it.get_input_details()[0]["index"], x.reshape(1, FEATS))
        it.invoke()
        return float(it.get_tensor(it.get_output_details()[0]["index"])[0][0])

    json.dump({
        "description": "Generated by tool/legacy_mfcc_reference.py (NumPy reference of TarsosDSP 2.4 MFCC). Synthetic test signal, not a heart sound.",
        "center_frequencies": c,
        "raw_mfcc_first_12": raw[:12],
        "features_population_std": [float(v) for v in pop],
        "features_sample_std": [float(v) for v in smp],
        "model_output_population_std": run(pop),
        "model_output_sample_std": run(smp),
        "filtered_every_100th": [int(v) for v in filtered[::100]],
        "features_filtered_population_std": [float(v) for v in fpop],
        "model_output_filtered_population_std": run(fpop),
    }, open(f"{out_dir}/legacy_mfcc_expected.json", "w"), indent=1)
    print("centers", c[:4], c[-4:], "out", run(pop), run(smp))


if __name__ == "__main__":
    main()
