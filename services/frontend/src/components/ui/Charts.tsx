import type { ReactNode } from "react";
import { formatDate } from "../../lib/format";
import { labelMeta } from "../../lib/labels";
import type { Bucket, DayCount } from "../../lib/series";

const SHORT_MONTH = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

/** Small trend line for a number card. Decorative: the number next to it carries the meaning. */
export function Sparkline({ values, className }: { values: number[]; className?: string }) {
  if (values.length < 2) return null;
  const max = Math.max(1, ...values);
  const step = 100 / (values.length - 1);
  const pts = values.map((v, i) => `${(i * step).toFixed(2)},${(30 - (v / max) * 26).toFixed(2)}`);
  return (
    <svg aria-hidden="true" viewBox="0 0 100 32" preserveAspectRatio="none" className={className}>
      <path d={`M0,32 L${pts.join(" L")} L100,32 Z`} className="fill-current opacity-10" />
      <polyline points={pts.join(" ")} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

const ORDER: Bucket[] = ["normal", "abnormal", "poor_quality", "other", "pending"];
const FILL: Record<Bucket, string> = {
  normal: "bg-normal-bar",
  abnormal: "bg-abnormal-bar",
  poor_quality: "bg-[repeating-linear-gradient(135deg,var(--color-poor-bar)_0_3px,var(--color-poor-hatch)_3px_5px)]",
  other: "bg-ink-500",
  pending: "bg-border-control/40",
};
const LEGEND: Record<Bucket, string> = {
  normal: labelMeta("normal").text,
  abnormal: labelMeta("abnormal").text,
  poor_quality: labelMeta("poor_quality").text,
  other: "Hasil lain",
  pending: "Belum ada hasil",
};

function dayLabel(date: string): string {
  const [, m, d] = date.split("-").map(Number);
  return `${d} ${SHORT_MONTH[(m ?? 1) - 1]}`;
}

/** Recordings per day, stacked by AI result, with a data table for screen readers. */
export function DailyBars({ days, caption }: { days: DayCount[]; caption: string }) {
  const max = Math.max(1, ...days.map((d) => d.total));
  const top = max <= 4 ? 4 : Math.ceil(max / 4) * 4;
  const used = ORDER.filter((b) => days.some((d) => d.counts[b] > 0));
  const legend = used.length ? used : (["normal", "abnormal", "poor_quality"] as Bucket[]);
  const empty = days.every((d) => d.total === 0);
  return (
    <figure className="m-0 flex flex-col gap-3">
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-ink-700" aria-hidden="true">
        {legend.map((b) => (
          <span key={b} className="inline-flex items-center gap-1.5">
            <span className={`size-2.5 rounded-[3px] ${FILL[b]}`} />
            {LEGEND[b]}
          </span>
        ))}
      </div>
      <div className="relative ml-8 h-44" aria-hidden="true">
        {[0, 0.25, 0.5, 0.75, 1].map((f) => (
          <div key={f} className="absolute inset-x-0 border-t border-dashed border-border-subtle" style={{ bottom: `${f * 100}%` }}>
            <span className="tabular absolute -top-2 -left-0.5 -translate-x-full pr-2 text-xs text-ink-500">{Math.round(top * f)}</span>
          </div>
        ))}
        {empty && (
          <div className="absolute inset-0 grid place-items-center">
            <span className="rounded-sm bg-surface-card px-3 py-1.5 text-[13px] font-semibold text-ink-700">Belum ada rekaman dalam 14 hari terakhir</span>
          </div>
        )}
        <div className="absolute inset-0 ml-1 flex items-end gap-[6%] px-[1%]">
          {days.map((d) => (
            <div key={d.date} className="flex h-full min-w-0 flex-1 flex-col justify-end" title={`${dayLabel(d.date)}: ${d.total} rekaman`}>
              <div className="flex flex-col-reverse overflow-hidden rounded-t-[4px]" style={{ height: `${(d.total / top) * 100}%` }}>
                {ORDER.filter((b) => d.counts[b] > 0).map((b) => (
                  <div key={b} className={FILL[b]} style={{ height: `${(d.counts[b] / d.total) * 100}%` }} />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="ml-9 flex gap-[6%] px-[1%] text-xs text-ink-500" aria-hidden="true">
        {days.map((d, i) => (
          <span key={d.date} className="tabular min-w-0 flex-1 text-center whitespace-nowrap">
            {(days.length - 1 - i) % Math.ceil(days.length / 7) === 0 ? dayLabel(d.date) : ""}
          </span>
        ))}
      </div>
      <figcaption className="text-[13px] text-ink-500">{caption}</figcaption>
      {/* Visually hidden via a wrapper: browsers draw <caption> outside the table box, so
          sr-only on the <table> itself would leave the caption on screen. */}
      <div className="sr-only" data-testid="chart-table">
      <table>
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Tanggal</th>
            <th scope="col">Jumlah</th>
            {legend.map((b) => (
              <th key={b} scope="col">
                {LEGEND[b]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {days
            .filter((d) => d.total > 0)
            .map((d) => (
              <tr key={d.date}>
                <th scope="row">{formatDate(d.date)}</th>
                <td>{d.total}</td>
                {legend.map((b) => (
                  <td key={b}>{d.counts[b]}</td>
                ))}
              </tr>
            ))}
        </tbody>
      </table>
      </div>
    </figure>
  );
}

const RING: Record<string, string> = {
  normal: "stroke-normal-bar",
  abnormal: "stroke-abnormal-bar",
  poor: "stroke-poor-bar",
  other: "stroke-ink-500",
  pending: "stroke-ink-500",
};

/** Donut showing one share (0..1). The label next to it says what it means. */
export function Ring({ value, tone, size = 112, children }: { value: number; tone: string; size?: number; children?: ReactNode }) {
  const r = 42;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  return (
    <div className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg aria-hidden="true" viewBox="0 0 100 100" className="absolute inset-0 size-full -rotate-90">
        <circle cx="50" cy="50" r={r} fill="none" className="stroke-surface-sunken" strokeWidth="9" />
        <circle cx="50" cy="50" r={r} fill="none" className={RING[tone] ?? RING.other} strokeWidth="9" strokeLinecap="round" strokeDasharray={`${v * c} ${c}`} />
      </svg>
      <div className="relative text-center">{children}</div>
    </div>
  );
}
