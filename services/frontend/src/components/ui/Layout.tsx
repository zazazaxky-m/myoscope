import type { ReactNode } from "react";

export function Card({ children, className, as: Tag = "section", padding = "p-6 max-sm:p-4", strong }: {
  children: ReactNode;
  className?: string;
  as?: "section" | "div" | "article" | "aside";
  padding?: string;
  /** Denser glass for forms and panels with a lot of small text. */
  strong?: boolean;
}) {
  return <Tag className={`${strong ? "glass-strong" : "glass"} rounded-md ${padding} ${className ?? ""}`}>{children}</Tag>;
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-h1 max-sm:text-[26px] max-sm:leading-[34px]">{title}</h1>
        {subtitle && <p className="m-0 max-w-[680px] text-ink-700">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function StatCard({ label, value, hint, icon, tone = "text-ink-700" }: {
  label: string;
  value: number | string;
  hint?: string;
  icon?: ReactNode;
  tone?: string;
}) {
  return (
    <div className="glass group relative h-full overflow-hidden rounded-md p-5 max-sm:p-3.5">
      <div className="flex flex-col gap-1">
        <span className={`flex items-center gap-2 text-sm leading-5 font-semibold ${tone}`}>
          {icon && <span className="grid size-7 place-items-center rounded-full bg-white/80 shadow-card">{icon}</span>}
          {label}
        </span>
        <span className="tabular text-data-lg max-sm:text-[28px] max-sm:leading-9">{value}</span>
        {hint && <span className="text-sm leading-5 text-ink-500">{hint}</span>}
      </div>
    </div>
  );
}

/** Wrapper for list pages: frosted panel holding filters and a table. */
export function ListPanel({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section aria-label={label} className="glass flex flex-col gap-4 rounded-md p-5 max-sm:p-3.5">
      {children}
    </section>
  );
}

export const TABLE_WRAP = "relative overflow-x-auto rounded-md border border-glass-border bg-white/55";
export const TH = "border-b border-border-subtle bg-surface-page/70 px-4 py-3 text-left font-semibold whitespace-nowrap text-ink-700";
export const TR = "border-b border-border-subtle last:border-b-0 transition-colors hover:bg-primary-50/70";

export function Pagination({ total, limit, offset, onChange }: {
  total: number;
  limit: number;
  offset: number;
  onChange: (offset: number) => void;
}) {
  if (total <= limit) {
    return <p className="m-0 text-sm text-ink-700">{total} data</p>;
  }
  const from = offset + 1;
  const to = Math.min(offset + limit, total);
  const btn =
    "h-9 rounded-sm border border-border-control bg-surface-card px-3 text-sm font-semibold text-primary-700 transition-colors hover:bg-primary-50 disabled:cursor-not-allowed disabled:opacity-50";
  return (
    <nav aria-label="Halaman" className="flex flex-wrap items-center justify-between gap-3">
      <p className="m-0 text-sm text-ink-700">
        Menampilkan <span className="tabular">{from}–{to}</span> dari <span className="tabular">{total}</span>
      </p>
      <div className="flex gap-2">
        <button type="button" className={btn} disabled={offset === 0} onClick={() => onChange(Math.max(0, offset - limit))}>
          Sebelumnya
        </button>
        <button type="button" className={btn} disabled={to >= total} onClick={() => onChange(offset + limit)}>
          Berikutnya
        </button>
      </div>
    </nav>
  );
}

export function Avatar({ text, size = "md" }: { text: string; size?: "md" | "lg" }) {
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center rounded-full bg-linear-to-br from-primary-100 to-aqua-300/60 font-bold text-primary-700 ring-1 ring-white/80 ${
        size === "lg" ? "size-12 text-base" : "size-9 text-sm"
      }`}
    >
      {text}
    </span>
  );
}

/** Heartbeat trace (two beats: S1, S2), the one motif of the brand. */
export function HeartTrace({ className, animated }: { className?: string; animated?: boolean }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 320 60" preserveAspectRatio="none" className={`${animated ? "animate-trace" : ""} ${className ?? ""}`}>
      <path
        d="M0 32h70l10-22 16 44 10-26h20l8-14 8 20 6-8h172"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
