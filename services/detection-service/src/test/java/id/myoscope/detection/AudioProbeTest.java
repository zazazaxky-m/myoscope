package id.myoscope.detection;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import id.myoscope.detection.audio.AudioProbe;
import id.myoscope.detection.config.MyoscopeProperties;
import id.myoscope.detection.prediction.PredictionRunner;
import id.myoscope.detection.web.ApiException;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.databind.json.JsonMapper;

/** Audio validation with the real ffprobe/ffmpeg (no Spring, no database). */
class AudioProbeTest {

    private final AudioProbe probe = new AudioProbe(new MyoscopeProperties(null, null, null, null,
            new MyoscopeProperties.Audio(20L * 1024 * 1024, 3, 120, Duration.ofSeconds(30)), null),
            JsonMapper.builder().build());

    @ParameterizedTest
    @ValueSource(ints = {2000, 4000, 8000, 11025, 22050, 44100, 48000, 96000})
    void anySampleRate(int rate) {
        AudioProbe.AudioInfo info = probe.probe(IntegrationTest.wav(5.0, rate));
        assertThat(info.sampleRate()).isEqualTo(rate);
        assertThat(info.durationSec()).isBetween(4.99, 5.01);
        assertThat(info.contentType()).isEqualTo("audio/wav");
    }

    @Test
    void wavWithExtraChunksBeforeData() {
        // RIFF with JUNK and LIST chunks: the data chunk starts well after byte 44.
        int rate = 4000;
        int n = rate * 4;
        ByteBuffer pcm = ByteBuffer.allocate(n * 2).order(ByteOrder.LITTLE_ENDIAN);
        for (int i = 0; i < n; i++) {
            pcm.putShort((short) (Math.sin(i / 10.0) * 8000));
        }
        byte[] wav = riff(chunk("JUNK", new byte[28]), chunk("fmt ", fmt(rate)),
                chunk("LIST", "INFOISFT\u0005\u0000\u0000\u0000test\u0000".getBytes(StandardCharsets.ISO_8859_1)),
                chunk("data", pcm.array()));
        AudioProbe.AudioInfo info = probe.probe(wav);
        assertThat(info.durationSec()).isBetween(3.99, 4.01);
        assertThat(info.sampleRate()).isEqualTo(rate);
    }

    @Test
    void ffmpegOnlyFormats(@TempDir Path dir) throws Exception {
        Path m4a = dir.resolve("rec.m4a");
        new ProcessBuilder("ffmpeg", "-v", "error", "-f", "lavfi", "-i", "sine=frequency=80:sample_rate=48000:duration=6",
                "-ac", "2", "-c:a", "aac", m4a.toString()).inheritIO().start().waitFor();
        AudioProbe.AudioInfo info = probe.probe(Files.readAllBytes(m4a));
        assertThat(info.channels()).isEqualTo(2);
        assertThat(info.codec()).isEqualTo("aac");
        assertThat(info.contentType()).isEqualTo("audio/mp4");
        assertThat(info.durationSec()).isBetween(5.9, 6.1);
    }

    @Test
    void rejections() {
        assertCode(new byte[0], "audio_empty");
        assertCode("hello, this is text".repeat(100).getBytes(), "audio_not_decodable");
        assertCode("ffconcat version 1.0\nfile '/etc/hostname'\n".getBytes(), "audio_not_decodable");
        assertCode(IntegrationTest.wav(2.5, 8000), "audio_too_short");
        assertCode(IntegrationTest.wav(121, 1000), "audio_too_long");
        assertCode(IntegrationTest.wav(5, 500), "audio_unsupported");
        assertThatThrownBy(() -> probe.probe(new byte[21 * 1024 * 1024]))
                .isInstanceOf(ApiException.class)
                .satisfies(e -> assertThat(((ApiException) e).code()).isEqualTo("file_too_large"));
    }

    @Test
    void backoffGrowsAndIsCapped() {
        Duration base = Duration.ofSeconds(15);
        Duration max = Duration.ofMinutes(10);
        assertThat(PredictionRunner.backoff(1, base, max)).isEqualTo(Duration.ofSeconds(15));
        assertThat(PredictionRunner.backoff(2, base, max)).isEqualTo(Duration.ofSeconds(30));
        assertThat(PredictionRunner.backoff(4, base, max)).isEqualTo(Duration.ofMinutes(2));
        assertThat(PredictionRunner.backoff(10, base, max)).isEqualTo(max);
        assertThat(PredictionRunner.backoff(500, base, max)).isEqualTo(max);
    }

    private void assertCode(byte[] data, String code) {
        assertThatThrownBy(() -> probe.probe(data))
                .isInstanceOf(ApiException.class)
                .satisfies(e -> assertThat(((ApiException) e).code()).isEqualTo(code));
    }

    private static byte[] fmt(int rate) {
        return ByteBuffer.allocate(16).order(ByteOrder.LITTLE_ENDIAN)
                .putShort((short) 1).putShort((short) 1).putInt(rate).putInt(rate * 2)
                .putShort((short) 2).putShort((short) 16).array();
    }

    private static byte[] chunk(String id, byte[] payload) {
        int padded = payload.length + (payload.length % 2);
        return ByteBuffer.allocate(8 + padded).order(ByteOrder.LITTLE_ENDIAN)
                .put(id.getBytes(StandardCharsets.US_ASCII)).putInt(payload.length).put(payload).array();
    }

    private static byte[] riff(byte[]... chunks) {
        int size = 4;
        for (byte[] c : chunks) {
            size += c.length;
        }
        ByteBuffer out = ByteBuffer.allocate(8 + size).order(ByteOrder.LITTLE_ENDIAN)
                .put("RIFF".getBytes(StandardCharsets.US_ASCII)).putInt(size).put("WAVE".getBytes(StandardCharsets.US_ASCII));
        for (byte[] c : chunks) {
            out.put(c);
        }
        return out.array();
    }

    @SuppressWarnings("unused")
    private static void unused() throws IOException {
        // keep IOException import for ffmpeg helpers
    }
}
