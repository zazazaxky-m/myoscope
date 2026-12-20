// Waveform peaks from decoded audio (Web Audio API). Pure function, tested in isolation.

/**
 * Peak amplitude per bucket, normalised so the loudest bucket is 1.
 * `channels` are the decoded channel arrays; they are averaged to mono.
 */
export function computePeaks(channels: Float32Array[], buckets: number): number[] {
  const length = channels[0]?.length ?? 0;
  if (length === 0 || buckets <= 0) return [];
  const size = Math.max(1, Math.floor(length / buckets));
  const peaks: number[] = [];
  let max = 0;
  for (let b = 0; b < buckets; b++) {
    const start = b * size;
    const end = b === buckets - 1 ? length : Math.min(length, start + size);
    let peak = 0;
    for (let i = start; i < end; i++) {
      let v = 0;
      for (const ch of channels) v += ch[i] ?? 0;
      v = Math.abs(v / channels.length);
      if (v > peak) peak = v;
    }
    peaks.push(peak);
    if (peak > max) max = peak;
  }
  return max > 0 ? peaks.map((p) => p / max) : peaks;
}

/** Downsample peaks to `n` bars, keeping the maximum of each group (no lost beats). */
export function poolPeaks(peaks: number[], n: number): number[] {
  if (n <= 0 || peaks.length === 0) return [];
  if (n >= peaks.length) return peaks.slice();
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const start = Math.floor((i * peaks.length) / n);
    const end = Math.max(start + 1, Math.floor(((i + 1) * peaks.length) / n));
    let m = 0;
    for (let j = start; j < end; j++) m = Math.max(m, peaks[j] ?? 0);
    out.push(m);
  }
  return out;
}

export async function decodePeaks(data: ArrayBuffer, buckets: number): Promise<{ peaks: number[]; duration: number }> {
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new Ctx();
  try {
    // decodeAudioData detaches the buffer: give it a copy, the caller keeps the original.
    const buffer = await ctx.decodeAudioData(data.slice(0));
    const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
    return { peaks: computePeaks(channels, buckets), duration: buffer.duration };
  } finally {
    void ctx.close();
  }
}
