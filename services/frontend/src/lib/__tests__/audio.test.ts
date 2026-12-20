import { describe, expect, it } from "vitest";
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
