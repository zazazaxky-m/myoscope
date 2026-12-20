// Display text for API codes. The API stores codes only; every word the user reads is here.
// Never write "serangan jantung", "MI" or "diagnosis" as a claim (see docs/design/README.md).

export type Tone = "normal" | "abnormal" | "poor" | "pending" | "other";

export interface LabelMeta {
  code: string;
  text: string;
  tone: Tone;
  /** One sentence for the patient result panel. */
  headline: string;
  advice: string;
}

const KNOWN: Record<string, Omit<LabelMeta, "code">> = {
  normal: {
    text: "Normal",
    tone: "normal",
    headline: "Bunyi jantung Anda terdengar sesuai pola normal.",
    advice: "Tetap periksa rutin sesuai anjuran dokter.",
  },
  abnormal: {
    text: "Tidak normal",
    tone: "abnormal",
    headline: "Bunyi jantung Anda terdengar berbeda dari pola normal.",
    advice: "Ini belum tentu penyakit tertentu. Bicarakan hasil ini dengan dokter Anda.",
  },
  poor_quality: {
    text: "Rekaman kurang jelas",
    tone: "poor",
    headline: "Rekaman kurang jelas untuk dianalisis.",
    advice: "Rekam ulang di tempat tenang, tempelkan stetoskop dengan mantap di kulit, lalu unggah lagi.",
  },
};

export function labelMeta(code: string): LabelMeta {
  const known = KNOWN[code];
  if (known) return { code, ...known };
  return {
    code,
    text: `Hasil lain: ${code}`,
    tone: "other",
    headline: `AI memberi kategori "${code}".`,
    advice: "Bicarakan hasil ini dengan dokter Anda.",
  };
}

/** Fixed display order: known labels first, then others alphabetically. */
export function orderedLabels(codes: string[]): string[] {
  const order = ["normal", "abnormal", "poor_quality"];
  return [...codes].sort((a, b) => {
    const ia = order.indexOf(a);
    const ib = order.indexOf(b);
    if (ia !== -1 || ib !== -1) return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    return a.localeCompare(b);
  });
}

export const SITE_TEXT: Record<string, string> = {
  aortic: "Aorta",
  pulmonic: "Pulmonal",
  tricuspid: "Trikuspid",
  mitral: "Mitral",
  other: "Lainnya",
};

export const DISCLAIMER = "Hasil AI adalah alat bantu, bukan diagnosis medis. Konsultasikan dengan dokter.";
