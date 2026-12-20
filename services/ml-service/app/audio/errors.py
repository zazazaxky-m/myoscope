"""Errors raised while decoding or validating uploaded audio.

Every error carries a stable machine-readable ``code`` that is returned in
RFC 9457 problem responses. Messages never contain audio content or personal data.
"""


class AudioError(Exception):
    """Base class. ``code`` is stable and safe to return to API clients."""

    code = "audio_invalid"

    def __init__(self, message: str) -> None:
        super().__init__(message)
        self.message = message


class AudioEmptyError(AudioError):
    code = "audio_empty"


class AudioTooLargeError(AudioError):
    code = "file_too_large"


class AudioNotDecodableError(AudioError):
    """The bytes are not a supported audio file (corrupt, not audio, or unknown format)."""

    code = "audio_not_decodable"


class AudioTooShortError(AudioError):
    code = "audio_too_short"


class AudioTooLongError(AudioError):
    code = "audio_too_long"


class AudioUnsupportedError(AudioError):
    """Decodable, but with properties we refuse (absurd sample rate, non-finite samples)."""

    code = "audio_unsupported"
