// Phonocardiogram drawing: the envelope of a heart sound recording, mirrored around a baseline,
// the way a PCG is printed on chart paper. Used for real recordings (AudioPlayer) and for the one
// illustrative trace on the landing page and the sign-in panel.

const W = 1000;
const H = 100;
const MID = H / 2;

/** SVG path of a mirrored envelope from normalised peaks (0..1). */
export function envelopePath(peaks: number[], gain = 0.92): string {
  if (peaks.length === 0) return `M0 ${MID}H${W}`;
  const step = W / Math.max(1, peaks.length - 1);
  const amp = (p: number) => Math.max(0.6, p * MID * gain);
  let d = `M0 ${MID}`;
  peaks.forEach((p, i) => {
    d += `L${(i * step).toFixed(1)} ${(MID - amp(p)).toFixed(1)}`;
  });
  for (let i = peaks.length - 1; i >= 0; i--) {
    d += `L${(i * step).toFixed(1)} ${(MID + amp(peaks[i] ?? 0)).toFixed(1)}`;
  }
  return `${d}Z`;
}

/**
 * Deterministic "lub-dub" envelope: S1 (longer, louder) and S2 (shorter) per cycle, with a little
 * fine structure so it reads as sound, not as a logo. `beats` gives the S1/S2 centres (0..1).
 */
export function syntheticPcg(cycles = 3, points = 420): { peaks: number[]; beats: { s1: number; s2: number }[] } {
  const peaks: number[] = [];
  const beats: { s1: number; s2: number }[] = [];
  const period = 1 / cycles;
  for (let c = 0; c < cycles; c++) {
    const start = c * period;
    beats.push({ s1: start + period * 0.18, s2: start + period * 0.5 });
  }
  for (let i = 0; i < points; i++) {
    const x = i / (points - 1);
    let a = 0.025 + 0.015 * Math.abs(Math.sin(i * 1.7) * Math.sin(i * 0.31));
    for (const b of beats) {
      const s1 = Math.exp(-(((x - b.s1) / (period * 0.045)) ** 2));
      const s2 = 0.62 * Math.exp(-(((x - b.s2) / (period * 0.032)) ** 2));
      a += (s1 + s2) * (0.72 + 0.28 * Math.abs(Math.sin(i * 2.3)));
    }
    peaks.push(Math.min(1, a));
  }
  return { peaks, beats };
}

/**
 * Static or self-drawing PCG illustration. With `annotate`, the first cycle is labelled S1 and S2
 * (HTML labels, so the stretched SVG never distorts the text).
 */
export function PcgIllustration({
  className,
  traceClassName,
  annotate,
  draw,
  cycles = 3,
}: {
  className?: string;
  traceClassName?: string;
  annotate?: boolean;
  draw?: boolean;
  cycles?: number;
}) {
  const { peaks, beats } = syntheticPcg(cycles);
  const first = beats[0];
  return (
    <div aria-hidden="true" className={`relative ${className ?? ""}`}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className={`block size-full ${draw ? "animate-draw" : ""} ${traceClassName ?? ""}`}>
        <line x1="0" x2={W} y1={MID} y2={MID} stroke="currentColor" strokeOpacity="0.35" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        <path d={envelopePath(peaks, 0.95)} fill="currentColor" />
      </svg>
      {annotate && first && (
        <>
          <span className="absolute -top-6 -translate-x-1/2 text-[13px] leading-4 font-semibold" style={{ left: `${first.s1 * 100}%` }}>
            S1
          </span>
          <span className="absolute -top-6 -translate-x-1/2 text-[13px] leading-4 font-semibold" style={{ left: `${first.s2 * 100}%` }}>
            S2
          </span>
        </>
      )}
    </div>
  );
}
