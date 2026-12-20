package id.myoscope.detection.audio;

import id.myoscope.detection.config.MyoscopeProperties;
import id.myoscope.detection.web.ApiException;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFilePermissions;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Validates an upload before it is stored, so a recording can be accepted (status pending) even
 * when ml-service is down. Uses ffprobe/ffmpeg: headers are parsed by FFmpeg, never by hand (WAV
 * headers are not always 44 bytes). ml-service validates again and has the final word.
 *
 * <p>Duration is measured by decoding (a cheap 1 kHz mono decode, capped at max+1 seconds), not
 * read from the header, which may be missing or wrong.
 */
@Component
public class AudioProbe {

    /** Demuxers allowed for uploads; playlists/concat scripts and network protocols are refused. */
    static final String FORMAT_WHITELIST = "wav,w64,aiff,caf,flac,ogg,mp3,aac,mov,mp4,m4a,3gp,matroska,webm,amr";
    private static final int COUNT_RATE = 1000;
    private static final int MIN_SAMPLE_RATE = 1000;
    private static final int MAX_SAMPLE_RATE = 384_000;
    private static final int MAX_CHANNELS = 32;

    private static final Map<String, String> CONTENT_TYPES = Map.ofEntries(
            Map.entry("wav", "audio/wav"),
            Map.entry("w64", "audio/x-w64"),
            Map.entry("aiff", "audio/aiff"),
            Map.entry("caf", "audio/x-caf"),
            Map.entry("flac", "audio/flac"),
            Map.entry("ogg", "audio/ogg"),
            Map.entry("mp3", "audio/mpeg"),
            Map.entry("aac", "audio/aac"),
            Map.entry("mov", "audio/mp4"),
            Map.entry("matroska", "audio/webm"),
            Map.entry("amr", "audio/amr"));

    private final MyoscopeProperties.Audio limits;
    private final JsonMapper json;

    public AudioProbe(MyoscopeProperties properties, JsonMapper json) {
        this.limits = properties.audio();
        this.json = json;
    }

    public AudioInfo probe(byte[] data) {
        if (data.length == 0) {
            throw reject("audio_empty", "The uploaded file is empty.");
        }
        if (data.length > limits.maxBytes()) {
            throw new ApiException(HttpStatus.CONTENT_TOO_LARGE, "file_too_large",
                    "The file is larger than the " + limits.maxBytes() / (1024 * 1024) + " MB limit.");
        }
        Path dir = null;
        try {
            dir = Files.createTempDirectory("myoscope-probe-",
                    PosixFilePermissions.asFileAttribute(PosixFilePermissions.fromString("rwx------")));
            Path file = dir.resolve("input");
            Files.write(file, data);
            Stream stream = readStream(file);
            double duration = measureDuration(file);
            if (duration <= 0) {
                throw reject("audio_not_decodable", "The file contains no audio samples.");
            }
            if (duration < limits.minDurationSec()) {
                throw reject("audio_too_short", String.format(Locale.ROOT,
                        "The recording is %.1f s long; at least %.0f s is required.", duration, limits.minDurationSec()));
            }
            if (duration > limits.maxDurationSec()) {
                throw reject("audio_too_long", String.format(Locale.ROOT,
                        "The recording is longer than the %.0f s limit.", limits.maxDurationSec()));
            }
            String shortFormat = stream.container().split(",")[0];
            return new AudioInfo(duration, stream.sampleRate(), stream.channels(), stream.container(),
                    stream.codec(), CONTENT_TYPES.getOrDefault(shortFormat, "application/octet-stream"));
        } catch (IOException e) {
            throw new IllegalStateException("Could not run ffprobe", e);
        } finally {
            deleteQuietly(dir);
        }
    }

    private Stream readStream(Path file) throws IOException {
        byte[] out = run(List.of("ffprobe", "-v", "error",
                "-protocol_whitelist", "file", "-format_whitelist", FORMAT_WHITELIST,
                "-select_streams", "a:0",
                "-show_entries", "stream=codec_name,sample_rate,channels:format=format_name",
                "-of", "json", file.toString()));
        try {
            JsonNode root = json.readTree(out);
            JsonNode stream = root.path("streams").path(0);
            int sampleRate = Integer.parseInt(stream.path("sample_rate").asString());
            int channels = stream.path("channels").asInt();
            if (sampleRate < MIN_SAMPLE_RATE || sampleRate > MAX_SAMPLE_RATE) {
                throw reject("audio_unsupported", "Sample rate " + sampleRate + " Hz is outside the supported range.");
            }
            if (channels < 1 || channels > MAX_CHANNELS) {
                throw reject("audio_unsupported", "Unsupported channel count: " + channels + ".");
            }
            return new Stream(sampleRate, channels, stream.path("codec_name").asString("unknown"),
                    root.path("format").path("format_name").asString("unknown"));
        } catch (NumberFormatException | tools.jackson.core.JacksonException e) {
            throw reject("audio_not_decodable", "The file does not contain a readable audio stream.");
        }
    }

    /** Decodes to 1 kHz mono float32 (stopping just after the maximum) and counts samples. */
    private double measureDuration(Path file) throws IOException {
        byte[] pcm = run(List.of("ffmpeg", "-nostdin", "-v", "error",
                "-protocol_whitelist", "file", "-format_whitelist", FORMAT_WHITELIST,
                "-i", file.toString(), "-map", "0:a:0", "-vn", "-sn", "-dn",
                "-t", String.format(Locale.ROOT, "%.3f", limits.maxDurationSec() + 1),
                "-ac", "1", "-ar", Integer.toString(COUNT_RATE), "-f", "f32le", "pipe:1"));
        return (pcm.length / 4) / (double) COUNT_RATE;
    }

    private byte[] run(List<String> command) throws IOException {
        Process process = new ProcessBuilder(new ArrayList<>(command)).redirectError(ProcessBuilder.Redirect.DISCARD).start();
        Duration timeout = limits.ffmpegTimeout();
        try (InputStream stdout = process.getInputStream()) {
            ByteArrayOutputStream buffer = new ByteArrayOutputStream();
            Thread reader = Thread.ofVirtual().start(() -> {
                try {
                    stdout.transferTo(buffer);
                } catch (IOException ignored) {
                    // process killed
                }
            });
            if (!process.waitFor(timeout.toMillis(), TimeUnit.MILLISECONDS)) {
                process.destroyForcibly();
                throw reject("audio_not_decodable", "Decoding the audio took too long.");
            }
            reader.join(timeout.toMillis());
            if (process.exitValue() != 0) {
                // stderr may echo file metadata; it is discarded on purpose.
                throw reject("audio_not_decodable", "The file is not a supported audio file or is corrupted.");
            }
            return buffer.toByteArray();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            process.destroyForcibly();
            throw new IllegalStateException("Interrupted while probing audio", e);
        }
    }

    private static ApiException reject(String code, String detail) {
        return new ApiException(HttpStatus.UNPROCESSABLE_CONTENT, code, detail);
    }

    private static void deleteQuietly(Path dir) {
        if (dir == null) {
            return;
        }
        try (var files = Files.list(dir)) {
            files.forEach(f -> f.toFile().delete());
        } catch (IOException ignored) {
            // best effort
        }
        dir.toFile().delete();
    }

    private record Stream(int sampleRate, int channels, String codec, String container) {}

    /** Facts about an accepted upload. {@code container} is FFmpeg's demuxer name. */
    public record AudioInfo(double durationSec, int sampleRate, int channels, String container, String codec,
                            String contentType) {}
}
