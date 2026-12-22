import 'dart:math' as math;
import 'dart:typed_data';

/// The legacy app's audio filter (LiveMonitor.kt): two 25-100 Hz band-pass
/// stages, gain, soft clip and smoothing.
///
/// The legacy app recorded the filtered signal, so its model always read
/// filtered audio. This app records the original audio and filters a copy for
/// the model. The speaker uses the same formula in StethoscopeAudioBridge.kt.
///
/// Every step is rounded to 32-bit float like the Kotlin code: the model reads
/// 300-3000 Hz, where little is left after the filter, so rounding matters.
Int16List applyLegacyFilter(Int16List samples, {int sampleRate = 16000}) {
  final scratch = Float32List(1);
  double f(double v) {
    scratch[0] = v;
    return scratch[0];
  }

  final twoPi = f(2 * f(math.pi));
  final dt = f(1 / sampleRate);
  final rcLow = f(1 / f(twoPi * 100));
  final alphaLow = f(dt / f(rcLow + dt));
  final rcHigh = f(1 / f(twoPi * 25));
  final alphaHigh = f(rcHigh / f(rcHigh + dt));
  final knee = f(0.6), keep = f(0.85), take = f(0.15);

  var lp1 = 0.0, hp1 = 0.0, in1 = 0.0;
  var lp2 = 0.0, hp2 = 0.0, in2 = 0.0;
  var previous = 0;
  final out = Int16List(samples.length);
  for (var i = 0; i < samples.length; i++) {
    lp1 = f(lp1 + f(alphaLow * f(samples[i] - lp1)));
    hp1 = f(alphaHigh * f(f(hp1 + lp1) - in1));
    in1 = lp1;
    lp2 = f(lp2 + f(alphaLow * f(hp1 - lp2)));
    hp2 = f(alphaHigh * f(f(hp2 + lp2) - in2));
    in2 = lp2;
    final band = f(hp2 * 2).toInt().clamp(-32768, 32767);

    var x = f(f(band * 8.0) / 32767);
    if (x > knee) {
      final d = f(x - knee);
      x = f(knee + f(d / f(1 + f(d * d))));
    } else if (x < -knee) {
      final d = f(x + knee);
      x = f(-knee + f(d / f(1 + f(d * d))));
    }
    final v = f(x * 32767).toInt();
    previous = f(f(previous * keep) + f(v * take)).toInt();
    out[i] = previous.clamp(-32768, 32767);
  }
  return out;
}
