import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DailyBars } from "../ui/Charts";
import { dailyCounts } from "../../lib/series";

describe("DailyBars", () => {
  it("keeps the screen-reader table (and its caption) inside a visually hidden wrapper", () => {
    // A caption is drawn outside the table box, so sr-only must sit on a wrapper, not on <table>.
    render(<DailyBars days={dailyCounts([])} caption="Belum ada rekaman." />);
    const table = screen.getByRole("table", { hidden: true });
    expect(table).not.toHaveClass("sr-only");
    expect(table.parentElement).toHaveClass("sr-only");
    expect(table.querySelector("caption")).toHaveTextContent("Belum ada rekaman.");
  });

  it("says when there are no recordings instead of drawing empty axes", () => {
    render(<DailyBars days={dailyCounts([])} caption="Belum ada rekaman." />);
    expect(screen.getByText("Belum ada rekaman dalam 14 hari terakhir")).toBeInTheDocument();
  });

  it("counts recordings per day by AI result", () => {
    const now = new Date(2026, 11, 20, 12);
    const at = (h: number) => new Date(2026, 11, 20, h).toISOString();
    const days = dailyCounts(
      [
        { created_at: at(9), status: "completed", prediction: { label: "normal" } as never },
        { created_at: at(10), status: "completed", prediction: { label: "abnormal" } as never },
        { created_at: at(11), status: "pending", prediction: null },
        { created_at: new Date(2026, 10, 1).toISOString(), status: "completed", prediction: { label: "normal" } as never },
      ],
      14,
      now,
    );
    expect(days).toHaveLength(14);
    expect(days[13]).toMatchObject({ date: "2026-12-20", total: 3, counts: { normal: 1, abnormal: 1, pending: 1 } });
    expect(days.slice(0, 13).every((d) => d.total === 0)).toBe(true);
  });
});
