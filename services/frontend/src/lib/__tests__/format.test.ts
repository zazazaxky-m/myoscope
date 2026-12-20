import { describe, expect, it } from "vitest";
import { ageFrom, formatBytes, formatClock, formatDate, formatDateTime, formatDuration, formatPercent, initials } from "../format";

describe("format", () => {
  it("formats dates the Indonesian way", () => {
    const iso = new Date(2026, 11, 20, 9, 41).toISOString();
    expect(formatDateTime(iso)).toBe("20 Des 2026, 09.41");
    expect(formatDate("2026-12-20")).toBe("20 Des 2026");
    expect(formatDate(null)).toBe("—");
    expect(formatDuration(12.4)).toBe("12 detik");
    expect(formatDuration(75)).toBe("1 menit 15 detik");
    expect(formatDuration(120)).toBe("2 menit");
  });

  it("uses a decimal comma for percentages", () => {
    expect(formatPercent(0.9123)).toBe("91%");
    expect(formatPercent(0.9123, 2)).toBe("91,23%");
    expect(formatPercent(0.0255, 2)).toBe("2,55%");
    expect(formatPercent(0.997121)).toBe(">99%");
    expect(formatPercent(0.001)).toBe("<1%");
    expect(formatPercent(0.9999999, 2)).toBe(">99,99%");
    expect(formatPercent(0.0000001, 2)).toBe("<0,01%");
    expect(formatPercent(1)).toBe("100%");
    expect(formatPercent(0)).toBe("0%");
  });

  it("formats clocks, sizes, ages and initials", () => {
    expect(formatClock(4.9)).toBe("00:04");
    expect(formatClock(125)).toBe("02:05");
    expect(formatBytes(96044)).toBe("94 KB");
    expect(formatBytes(3 * 1024 * 1024)).toBe("3,0 MB");
    expect(ageFrom("1975-04-02", new Date(2026, 11, 20))).toBe(51);
    expect(ageFrom("1975-12-21", new Date(2026, 11, 20))).toBe(50);
    expect(initials("dr. Sari Wulandari")).toBe("SW");
    expect(initials("Budi")).toBe("B");
  });
});
