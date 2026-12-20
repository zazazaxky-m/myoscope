import { describe, expect, it } from "vitest";
import { DISCLAIMER, labelMeta, orderedLabels } from "../labels";

const sources = import.meta.glob(["../../**/*.{ts,tsx}", "!../../**/__tests__/**", "!../../test/**"], {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

describe("labels", () => {
  it("maps the stored codes to the required display text", () => {
    expect(labelMeta("normal").text).toBe("Normal");
    expect(labelMeta("abnormal").text).toBe("Tidak normal");
    expect(labelMeta("poor_quality").text).toBe("Rekaman kurang jelas");
  });

  it("shows labels from newer models without breaking", () => {
    const meta = labelMeta("murmur");
    expect(meta.tone).toBe("other");
    expect(meta.text).toContain("murmur");
  });

  it("orders known labels first", () => {
    expect(orderedLabels(["poor_quality", "zeta", "abnormal", "normal", "alpha"])).toEqual(["normal", "abnormal", "poor_quality", "alpha", "zeta"]);
  });

  it("keeps the exact disclaimer text", () => {
    expect(DISCLAIMER).toBe("Hasil AI adalah alat bantu, bukan diagnosis medis. Konsultasikan dengan dokter.");
  });

  it("never claims to detect a heart attack (MI)", () => {
    expect(Object.keys(sources).length).toBeGreaterThan(20);
    for (const [file, text] of Object.entries(sources)) {
      // Every sentence of UI text that mentions a heart attack must deny detecting it (code comments excluded).
      const code = text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
      // JSX text may wrap across lines and tags: drop tags, join lines, then cut at sentence ends and code punctuation.
      const flat = code.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
      const sentences = flat.split(/(?<=[.!?])\s+|[;{}"`]/);
      for (const s of sentences) {
        if (/serangan jantung|infark|\bMI\b/i.test(s)) {
          expect(/\b(tidak|bukan)\b/i.test(s), `${file}: ${s.trim()}`).toBe(true);
        }
      }
    }
  });
});
