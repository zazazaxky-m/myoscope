"""Decoding and validation of uploaded audio."""

from __future__ import annotations

import shutil
import struct
import subprocess
from pathlib import Path

import numpy as np
import pytest

from app.audio import (
    AudioEmptyError,
    AudioLimits,
    AudioNotDecodableError,
    AudioTooLargeError,
    AudioTooLongError,
    AudioTooShortError,
    AudioUnsupportedError,
    decode_audio,
)
from tests.helpers import encode, tone, wav_bytes

needs_ffmpeg = pytest.mark.skipif(shutil.which("ffmpeg") is None, reason="ffmpeg not installed")


# --------------------------------------------------------------------------- helpers


def riff_chunks(wav: bytes) -> list[tuple[bytes, int, int]]:
    """(id, payload offset, size) of each top-level RIFF chunk. Used only to *check fixtures*."""
    assert wav[:4] == b"RIFF" and wav[8:12] == b"WAVE"
    out, pos = [], 12
    while pos + 8 <= len(wav):
        cid, size = wav[pos : pos + 4], struct.unpack("<I", wav[pos + 4 : pos + 8])[0]
        out.append((cid, pos + 8, size))
        pos += 8 + size + (size & 1)
    return out


def build_wav(chunks: list[tuple[bytes, bytes]]) -> bytes:
    body = b"WAVE"
    for cid, payload in chunks:
        body += cid + struct.pack("<I", len(payload)) + payload
        if len(payload) % 2:
            body += b"\x00"  # RIFF pad byte for odd-sized chunks
    return b"RIFF" + struct.pack("<I", len(body)) + body


def fmt_pcm16(sr: int, channels: int = 1) -> bytes:
    return struct.pack("<HHIIHH", 1, channels, sr, sr * channels * 2, channels * 2, 16)


def pcm16(samples: np.ndarray) -> bytes:
    return (np.clip(samples, -1, 1) * 32767).astype("<i2").tobytes()


def ffmpeg_encode(tmp_path: Path, args: list[str], name: str) -> bytes:
    out = tmp_path / name
    subprocess.run(
        ["ffmpeg", "-nostdin", "-v", "error", "-y", *args, str(out)],
        check=True,
        capture_output=True,
    )
    return out.read_bytes()


# --------------------------------------------------------------------------- sample rates


@pytest.mark.parametrize("sr", [1000, 2000, 4000, 8000, 11025, 16000, 22050, 44100, 48000, 96000])
def test_wav_any_sample_rate(sr: int) -> None:
    src = tone(5.0, sr, freq=min(60.0, sr / 8))
    decoded = decode_audio(encode(src, sr))
    assert decoded.sample_rate == sr
    assert decoded.channels == 1
    assert decoded.duration_sec == pytest.approx(5.0, abs=1 / sr)
    assert decoded.waveform.dtype == np.float32
    np.testing.assert_allclose(decoded.waveform, src, atol=1 / 32767 + 1e-6)
    assert decoded.decoder == "soundfile"


# --------------------------------------------------------------------------- WAV variants


@pytest.mark.parametrize(
    "subtype, atol",
    [
        ("PCM_U8", 1 / 127),
        ("PCM_16", 1e-4),
        ("PCM_24", 1e-6),
        ("PCM_32", 1e-6),
        ("FLOAT", 1e-7),
        ("DOUBLE", 1e-7),
        ("ULAW", 0.02),
        ("ALAW", 0.02),
        ("IMA_ADPCM", 0.05),
        ("MS_ADPCM", 0.05),
    ],
)
def test_wav_subtypes(subtype: str, atol: float) -> None:
    src = tone(4.0, 8000, freq=50)
    decoded = decode_audio(encode(src, 8000, subtype=subtype))
    assert decoded.codec == subtype
    n = min(len(src), len(decoded.waveform))
    assert abs(len(decoded.waveform) - len(src)) < 1100  # ADPCM pads its last block
    # ADPCM encoders start with a small step size and need a few samples to adapt.
    skip = 64 if "ADPCM" in subtype else 0
    np.testing.assert_allclose(decoded.waveform[skip:n], src[skip:n], atol=atol)


@pytest.mark.parametrize("fmt", ["WAVEX", "RF64", "W64"])
def test_wav_container_variants(fmt: str) -> None:
    src = tone(4.0, 4000)
    decoded = decode_audio(encode(src, 4000, fmt=fmt))
    assert decoded.duration_sec == pytest.approx(4.0)
    np.testing.assert_allclose(decoded.waveform, src, atol=1e-4)


def test_stereo_is_mixed_to_mono_by_mean() -> None:
    left = tone(4.0, 8000, amp=0.6)
    stereo = np.stack([left, np.zeros_like(left)], axis=1)
    decoded = decode_audio(encode(stereo, 8000))
    assert decoded.channels == 2
    assert decoded.waveform.ndim == 1
    np.testing.assert_allclose(decoded.waveform, left / 2, atol=1e-4)


def test_header_with_extra_chunks_is_not_44_bytes() -> None:
    """JUNK before fmt, odd-sized LIST and fact between fmt and data: data starts far past 44."""
    sr = 4000
    src = tone(3.5, sr)
    wav = build_wav(
        [
            (b"JUNK", b"\x00" * 28),
            (b"fmt ", fmt_pcm16(sr)),
            (b"LIST", b"INFOISFT" + struct.pack("<I", 5) + b"test\x00"),  # odd size -> pad byte
            (b"fact", struct.pack("<I", len(src))),
            (b"data", pcm16(src)),
        ]
    )
    data_offset = next(off for cid, off, _ in riff_chunks(wav) if cid == b"data")
    assert data_offset > 44
    decoded = decode_audio(wav)
    assert decoded.duration_sec == pytest.approx(3.5)
    np.testing.assert_allclose(decoded.waveform, src, atol=1e-4)


def test_chunk_after_data_is_ignored() -> None:
    sr = 4000
    src = tone(3.5, sr)
    wav = build_wav([(b"fmt ", fmt_pcm16(sr)), (b"data", pcm16(src)), (b"LIST", b"INFOtrailing")])
    decoded = decode_audio(wav)
    assert len(decoded.waveform) == len(src)


@needs_ffmpeg
def test_ffmpeg_written_wav_has_78_byte_header(tmp_path: Path) -> None:
    wav = ffmpeg_encode(
        tmp_path,
        ["-f", "lavfi", "-i", "sine=frequency=50:sample_rate=8000:duration=5", "-c:a", "pcm_s16le"],
        "ffmpeg.wav",
    )
    data_offset = next(off for cid, off, _ in riff_chunks(wav) if cid == b"data")
    assert data_offset == 78, "fixture should reproduce FFmpeg's 78-byte header"
    decoded = decode_audio(wav)
    assert decoded.sample_rate == 8000
    assert decoded.duration_sec == pytest.approx(5.0, abs=1e-3)
    # sine generator amplitude is 1/8 of full scale
    assert np.max(np.abs(decoded.waveform)) == pytest.approx(0.125, abs=0.01)


def test_streaming_wav_with_oversized_data_length() -> None:
    """Recorders that stream often leave data size = 0xFFFFFFFF; samples must still be read."""
    sr = 4000
    src = tone(4.0, sr)
    payload = pcm16(src)
    wav = bytearray(build_wav([(b"fmt ", fmt_pcm16(sr)), (b"data", payload)]))
    data_size_pos = wav.index(b"data") + 4
    wav[data_size_pos : data_size_pos + 4] = b"\xff\xff\xff\xff"
    wav[4:8] = b"\xff\xff\xff\xff"
    decoded = decode_audio(bytes(wav))
    assert decoded.duration_sec == pytest.approx(4.0, abs=0.01)


# --------------------------------------------------------------------------- other formats


@pytest.mark.parametrize(
    "fmt, subtype",
    [("FLAC", "PCM_16"), ("OGG", "VORBIS"), ("MP3", "MPEG_LAYER_III"), ("AIFF", "PCM_16")],
)
def test_other_formats_via_libsndfile(fmt: str, subtype: str) -> None:
    sr = 16000 if fmt != "MP3" else 22050
    decoded = decode_audio(encode(tone(4.0, sr), sr, fmt=fmt, subtype=subtype))
    assert decoded.duration_sec == pytest.approx(4.0, abs=0.1)
    assert decoded.decoder == "soundfile"


@needs_ffmpeg
@pytest.mark.parametrize(
    "name, codec_args",
    [
        ("rec.m4a", ["-c:a", "aac", "-b:a", "64k"]),
        ("rec.webm", ["-c:a", "libopus", "-b:a", "48k"]),
    ],
)
def test_ffmpeg_only_formats(tmp_path: Path, name: str, codec_args: list[str]) -> None:
    data = ffmpeg_encode(
        tmp_path,
        [
            "-f",
            "lavfi",
            "-i",
            "sine=frequency=80:sample_rate=48000:duration=6",
            "-ac",
            "2",
            *codec_args,
        ],
        name,
    )
    decoded = decode_audio(data)
    assert decoded.decoder == "ffmpeg"
    assert decoded.channels == 2
    assert decoded.duration_sec == pytest.approx(6.0, abs=0.1)
    assert decoded.waveform.ndim == 1


# --------------------------------------------------------------------------- rejection


def test_empty() -> None:
    with pytest.raises(AudioEmptyError):
        decode_audio(b"")


@pytest.mark.parametrize(
    "payload",
    [
        b"this is just a text file, not audio\n" * 50,
        b"\x89PNG\r\n\x1a\n" + bytes(range(256)) * 20,
        bytes(np.random.default_rng(1).integers(0, 256, 50_000, dtype=np.uint8)),
        b"RIFF\x24\x00\x00\x00WAVEfmt ",  # header cut off
        b"%PDF-1.7\n" + b"0" * 4000,
    ],
    ids=["text", "png", "random", "truncated-header", "pdf"],
)
def test_not_audio_is_rejected(payload: bytes) -> None:
    with pytest.raises(AudioNotDecodableError):
        decode_audio(payload)


def test_wav_with_no_samples() -> None:
    wav = build_wav([(b"fmt ", fmt_pcm16(8000)), (b"data", b"")])
    with pytest.raises(AudioNotDecodableError):
        decode_audio(wav)


@needs_ffmpeg
def test_ffmpeg_refuses_playlist_and_concat_scripts() -> None:
    """Non-media demuxers (concat, HLS) could read other files; they are not whitelisted."""
    for payload in (
        b"ffconcat version 1.0\nfile '/etc/hostname'\n",
        b"#EXTM3U\n#EXT-X-TARGETDURATION:10\n#EXTINF:10,\nfile:///etc/hostname\n#EXT-X-ENDLIST\n",
    ):
        with pytest.raises(AudioNotDecodableError):
            decode_audio(payload)


def test_too_short() -> None:
    with pytest.raises(AudioTooShortError) as exc:
        decode_audio(wav_bytes(2.9, 4000))
    assert exc.value.code == "audio_too_short"


def test_exactly_min_and_max_duration_are_accepted() -> None:
    assert decode_audio(wav_bytes(3.0, 2000)).duration_sec == pytest.approx(3.0)
    assert decode_audio(wav_bytes(120.0, 2000)).duration_sec == pytest.approx(120.0)


def test_too_long() -> None:
    with pytest.raises(AudioTooLongError) as exc:
        decode_audio(wav_bytes(121.0, 2000))
    assert exc.value.code == "audio_too_long"


def test_decoding_is_bounded_for_very_long_files() -> None:
    """A 10-minute file is rejected without decoding all of it into memory."""
    with pytest.raises(AudioTooLongError):
        decode_audio(wav_bytes(600.0, 1000), AudioLimits(max_bytes=50 * 2**20))


def test_too_large() -> None:
    data = wav_bytes(5.0, 8000)
    with pytest.raises(AudioTooLargeError) as exc:
        decode_audio(data, AudioLimits(max_bytes=len(data) - 1))
    assert exc.value.code == "file_too_large"


def test_sample_rate_out_of_range() -> None:
    with pytest.raises(AudioUnsupportedError):
        decode_audio(encode(tone(5.0, 500, freq=20), 500))


def test_non_finite_samples() -> None:
    src = tone(4.0, 4000)
    src[100] = np.nan
    with pytest.raises(AudioUnsupportedError):
        decode_audio(encode(src, 4000, subtype="FLOAT"))
