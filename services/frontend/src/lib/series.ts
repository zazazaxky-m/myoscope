import type { Detection } from "./types";

export type Bucket = "normal" | "abnormal" | "poor_quality" | "other" | "pending";

export interface DayCount {
  /** Local date, YYYY-MM-DD. */
  date: string;
  counts: Record<Bucket, number>;
  total: number;
}

function localDay(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function bucketOf(d: Pick<Detection, "status" | "prediction">): Bucket {
  if (!d.prediction) return "pending";
  const l = d.prediction.label;
  return l === "normal" || l === "abnormal" || l === "poor_quality" ? l : "other";
}

/** Recordings per day for the last `days` days (oldest first), split by AI result. */
export function dailyCounts(items: Pick<Detection, "created_at" | "status" | "prediction">[], days = 14, now = new Date()): DayCount[] {
  const out: DayCount[] = [];
  const index = new Map<string, DayCount>();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const row: DayCount = { date: localDay(d), counts: { normal: 0, abnormal: 0, poor_quality: 0, other: 0, pending: 0 }, total: 0 };
    out.push(row);
    index.set(row.date, row);
  }
  for (const item of items) {
    const row = index.get(localDay(new Date(item.created_at)));
    if (!row) continue;
    row.counts[bucketOf(item)] += 1;
    row.total += 1;
  }
  return out;
}
