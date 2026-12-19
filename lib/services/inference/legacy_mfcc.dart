import 'dart:math' as math;
import 'dart:typed_data';

/// How the legacy code computed the standard deviation for z-scoring.
/// The two legacy Kotlin copies disagree; the model team must confirm.
enum StdMode {
  /// RecorderViewModel.kt: sqrt(mean((x - mean)^2)); falls back to 1 when
  /// the *variance* is below 1e-6.
  population,

  /// DoctorDetectionDetailViewModel.kt: Apache DescriptiveStatistics
  /// (divides by N - 1); falls back to 1 when the *std* is below 1e-6.
  sample,
}

class PreprocessingException implements Exception {
  const PreprocessingException(this.message);

  final String message;

  @override
  String toString() => 'PreprocessingException: $message';
}

/// Preprocessing parameters taken from the legacy app. Every value is
/// still to be confirmed by the model/training team.
abstract final class LegacyMfccConfig {
  static const int sampleRate = 16000;
  static const int frameSize = 2048;
  static const int overlap = 1024;
  static const int hop = frameSize - overlap;
  static const int cepstrumCoefficients = 13;
  static const int melFilters = 128;
  static const double minFrequency = 300;
  static const double maxFrequency = 3000;
  static const int featureCount = 532;
  static const double clip = 4.0;

  /// Frames needed to collect [featureCount] values (12 per frame).
  static const int framesNeeded =
      (featureCount + cepstrumCoefficients - 2) ~/ (cepstrumCoefficients - 1);

  /// Minimum samples so that every frame used is a full frame.
  static const int minSamples = frameSize + (framesNeeded - 1) * hop;
}

/// Reproduces the legacy MyoScope feature extraction (TarsosDSP 2.4 MFCC,
/// as used in RecorderViewModel.kt) on 16 kHz mono 16-bit samples.
///
/// Notes on fidelity:
/// - Samples are scaled by 1/32767 as TarsosDSP does.
/// - TarsosDSP 2.4 fills the filter-bank centre bins with an off-by-one
///   (`centerFrequencies[i - 1] = ...`), fixed upstream in 2019. The
///   legacy app used 2.4, so this port keeps that behaviour.
/// - The DC bin mixes in the Nyquist value, as JTransforms' packed output
///   does when TarsosDSP reads modulus(0).
/// - Arithmetic is double precision; TarsosDSP uses float, so values can
///   differ in the last digits.
///
/// Throws [PreprocessingException] instead of returning zero-filled
/// features when the input is unusable.
Float32List extractLegacyFeatures(
  Int16List samples, {
  StdMode stdMode = StdMode.population,
}) {
  if (samples.length < LegacyMfccConfig.minSamples) {
    final need = LegacyMfccConfig.minSamples / LegacyMfccConfig.sampleRate;
    throw PreprocessingException(
      'Recording too short: the model needs at least '
      '${need.toStringAsFixed(2)} s of audio.',
    );
  }

  final centers = legacyCenterFrequencies();
  final window = _hamming(LegacyMfccConfig.frameSize);
  final fft = _Fft(LegacyMfccConfig.frameSize);
  final collected = <double>[];
  final frame = Float64List(LegacyMfccConfig.frameSize);

  for (var start = 0;
      collected.length < LegacyMfccConfig.featureCount;
      start += LegacyMfccConfig.hop) {
    for (var i = 0; i < frame.length; i++) {
      frame[i] = samples[start + i] / 32767.0 * window[i];
    }
    final coefficients = _mfcc(fft.magnitudes(frame), centers);
    for (var i = 1; i < coefficients.length; i++) {
      if (collected.length < LegacyMfccConfig.featureCount) {
        collected.add(_toFloat(coefficients[i]));
      }
    }
  }

  for (final v in collected) {
    if (!v.isFinite) {
      throw const PreprocessingException('Feature extraction produced NaN');
    }
  }
  return _normalise(collected, stdMode);
}

/// Mel filter-bank centre bins exactly as TarsosDSP 2.4 computes them.
List<int> legacyCenterFrequencies() {
  const sr = LegacyMfccConfig.sampleRate;
  const n = LegacyMfccConfig.frameSize;
  const filters = LegacyMfccConfig.melFilters;
  final lower = _toFloat(math.max(LegacyMfccConfig.minFrequency, 25));
  final upper = _toFloat(math.min(LegacyMfccConfig.maxFrequency, sr / 2));

  final centers = List<int>.filled(filters + 2, 0);
  centers[0] = _javaRound(_toFloat(_toFloat(lower / sr) * n));
  centers[filters + 1] = n ~/ 2;
  final mel0 = _freqToMel(lower);
  final mel1 = _freqToMel(upper);
  final factor = _toFloat((mel1 - mel0) / (filters + 1));
  for (var i = 1; i <= filters; i++) {
    final fc = _toFloat(_toFloat(_inverseMel(mel0 + factor * i) / sr) * n);
    centers[i - 1] = _javaRound(fc); // TarsosDSP 2.4 indexing, see above
  }
  return centers;
}

List<double> _mfcc(Float64List bins, List<int> c) {
  const filters = LegacyMfccConfig.melFilters;
  final logBank = Float64List(filters);
  for (var k = 1; k <= filters; k++) {
    var num1 = 0.0;
    final den1 = (c[k] - c[k - 1] + 1).toDouble();
    for (var i = c[k - 1]; i <= c[k]; i++) {
      num1 += bins[i] * (i - c[k - 1] + 1);
    }
    num1 /= den1;
    var num2 = 0.0;
    final den2 = (c[k + 1] - c[k] + 1).toDouble();
    for (var i = c[k] + 1; i <= c[k + 1]; i++) {
      num2 += bins[i] * (1 - ((i - c[k]) / den2));
    }
    final energy = num1 + num2;
    final log = energy > 0 ? math.log(energy) : double.negativeInfinity;
    logBank[k - 1] = log < -50 ? -50 : log;
  }

  final out = List<double>.filled(LegacyMfccConfig.cepstrumCoefficients, 0);
  for (var i = 0; i < out.length; i++) {
    var sum = 0.0;
    for (var j = 0; j < filters; j++) {
      sum += logBank[j] * math.cos(math.pi * i / filters * (j + 0.5));
    }
    out[i] = sum;
  }
  return out;
}

Float32List _normalise(List<double> values, StdMode mode) {
  final n = values.length;
  final mean = values.reduce((a, b) => a + b) / n;
  var squares = 0.0;
  for (final v in values) {
    squares += (v - mean) * (v - mean);
  }
  double std;
  switch (mode) {
    case StdMode.population:
      final variance = squares / n;
      std = variance < 1e-6 ? 1 : math.sqrt(variance);
    case StdMode.sample:
      std = n > 1 ? math.sqrt(squares / (n - 1)) : 0;
      if (std < 1e-6) std = 1;
  }
  final out = Float32List(LegacyMfccConfig.featureCount);
  for (var i = 0; i < n; i++) {
    out[i] = ((values[i] - mean) / std)
        .clamp(-LegacyMfccConfig.clip, LegacyMfccConfig.clip);
  }
  return out;
}

Float64List _hamming(int n) {
  final w = Float64List(n);
  for (var i = 0; i < n; i++) {
    w[i] = _toFloat(0.54 - 0.46 * math.cos(2 * math.pi * i / (n - 1)));
  }
  return w;
}

double _freqToMel(double f) =>
    _toFloat(2595 * (math.log(1 + f / 700) / math.ln10));

double _inverseMel(double x) => _toFloat(700 * (math.pow(10, x / 2595) - 1));

/// Java Math.round(float).
int _javaRound(double x) => (x + 0.5).floor();

final Float32List _f32 = Float32List(1);
double _toFloat(double x) {
  _f32[0] = x;
  return _f32[0];
}

/// Radix-2 FFT returning TarsosDSP's mirrored magnitude spectrum.
class _Fft {
  _Fft(this.n)
      : _re = Float64List(n),
        _im = Float64List(n),
        _cos = Float64List(n ~/ 2),
        _sin = Float64List(n ~/ 2) {
    for (var i = 0; i < n ~/ 2; i++) {
      _cos[i] = math.cos(2 * math.pi * i / n);
      _sin[i] = math.sin(2 * math.pi * i / n);
    }
  }

  final int n;
  final Float64List _re;
  final Float64List _im;
  final Float64List _cos;
  final Float64List _sin;

  Float64List magnitudes(Float64List frame) {
    for (var i = 0; i < n; i++) {
      _re[i] = frame[i];
      _im[i] = 0;
    }
    _transform();
    final half = n ~/ 2;
    final mod = Float64List(half);
    // JTransforms packs Re[N/2] next to Re[0]; TarsosDSP's modulus(0)
    // therefore combines the DC and Nyquist bins.
    mod[0] = math.sqrt(_re[0] * _re[0] + _re[half] * _re[half]);
    for (var k = 1; k < half; k++) {
      mod[k] = math.sqrt(_re[k] * _re[k] + _im[k] * _im[k]);
    }
    final out = Float64List(n);
    for (var k = 0; k < half; k++) {
      out[k] = mod[k];
      out[n - 1 - k] = mod[k];
    }
    return out;
  }

  void _transform() {
    for (var i = 1, j = 0; i < n; i++) {
      var bit = n >> 1;
      for (; (j & bit) != 0; bit >>= 1) {
        j ^= bit;
      }
      j ^= bit;
      if (i < j) {
        final tr = _re[i];
        _re[i] = _re[j];
        _re[j] = tr;
        final ti = _im[i];
        _im[i] = _im[j];
        _im[j] = ti;
      }
    }
    for (var len = 2; len <= n; len <<= 1) {
      final step = n ~/ len;
      for (var i = 0; i < n; i += len) {
        for (var k = 0; k < len ~/ 2; k++) {
          final wr = _cos[k * step];
          final wi = -_sin[k * step];
          final a = i + k;
          final b = a + len ~/ 2;
          final xr = _re[b] * wr - _im[b] * wi;
          final xi = _re[b] * wi + _im[b] * wr;
          _re[b] = _re[a] - xr;
          _im[b] = _im[a] - xi;
          _re[a] += xr;
          _im[a] += xi;
        }
      }
    }
  }
}
