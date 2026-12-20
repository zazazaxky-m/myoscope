import { describe, expect, it } from "vitest";
import { timeTicks } from "../../components/ui/AudioPlayer";
import { envelopePath } from "../../components/ui/Trace";
import { computePeaks, poolPeaks } from "../audio";

describe("computePeaks", () => {
  it("returns one normalised peak per bucket", () => {
    const ch = new Float32Array([0, 0.1, -0.5, 0.2, 0, 0.25, 0, 0]);
    const peaks = computePeaks([ch], 4);
    [0.2, 1, 0.5, 0].forEach((v, i) => expect(peaks[i]).toBeCloseTo(v, 6));
    expect(peaks).toHaveLength(4);
  });

  it("averages channels to mono", () => {
    const left = new Float32Array([1, 0]);
    const right = new Float32Array([-1, 0.5]);
    // (1 + -1)/2 = 0 ; (0 + 0.5)/2 = 0.25 -> normalised to 1
    expect(computePeaks([left, right], 2)).toEqual([0, 1]);
  });

  it("pools peaks to the bar count that fits, keeping maxima", () => {
    expect(poolPeaks([0.1, 0.9, 0.2, 0.3, 1, 0.4], 3)).toEqual([0.9, 0.3, 1]);
    expect(poolPeaks([0.5, 1], 4)).toEqual([0.5, 1]);
    expect(poolPeaks([], 4)).toEqual([]);
  });

  it("handles empty or silent input", () => {
    expect(computePeaks([], 10)).toEqual([]);
    expect(computePeaks([new Float32Array(8)], 2)).toEqual([0, 0]);
  });
});

describe("trace drawing", () => {
  it("marks whole seconds on a round step that fits the width", () => {
    expect(timeTicks(12, 700)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(timeTicks(12, 600)).toEqual([0, 2, 4, 6, 8, 10, 12]);
    expect(timeTicks(12, 300)).toEqual([0, 5, 10]);
    expect(timeTicks(120, 600)).toEqual([0, 15, 30, 45, 60, 75, 90, 105, 120]);
  });

  it("draws a closed, mirrored envelope", () => {
    const d = envelopePath([0, 1, 0]);
    expect(d.startsWith("M0 50")).toBe(true);
    expect(d.endsWith("Z")).toBe(true);
    expect(d).toContain("L500.0 4.0");
    expect(d).toContain("L500.0 96.0");
  });
});
