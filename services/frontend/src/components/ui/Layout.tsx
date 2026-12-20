import type { ReactNode } from "react";
import { Sparkline } from "./Charts";

/** White card with a hairline border and a soft shadow. */
export function Card({ children, className, as: Tag = "section", padding = "p-5 max-sm:p-4" }: {
  children: ReactNode;
  className?: string;
  as?: "section" | "div" | "article" | "aside";
  padding?: string;
}) {
  return <Tag className={`rounded-md border border-border-subtle bg-surface-card shadow-xs ${padding} ${className ?? ""}`}>{children}</Tag>;
}

/** Card title row: title and short description on the left, an action on the right. */
export function CardHeader({ title, description, action, id, as: Tag = "h2" }: { title: string; description?: ReactNode; action?: ReactNode; id?: string; as?: "h2" | "h3" }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
      <div className="flex min-w-0 flex-col gap-0.5">
        <Tag id={id} className="m-0 text-base leading-6 font-semibold text-ink-900">
          {title}
        </Tag>
        {description && <p className="m-0 text-sm text-ink-500">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="flex max-w-[680px] flex-col gap-1">
        <h1 className="m-0 text-[28px] leading-9 font-bold tracking-[-0.02em] max-sm:text-[24px] max-sm:leading-8">{title}</h1>
        {subtitle && <p className="m-0 text-[15px] text-ink-700">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

/** Section heading inside a page: title on the left, an optional link or control on the right. */
export function SectionHeader({ title, children, as: Tag = "h2", id }: { title: string; children?: ReactNode; as?: "h2" | "h3"; id?: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-3">
      <Tag id={id} className="m-0 text-base leading-6 font-semibold">
        {title}
      </Tag>
      {children}
    </div>
  );
}

/** A number with its label and, when there is a series, a small trend line. */
export function StatCard({ label, value, note, trend, icon, tone = "text-primary-600" }: {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  trend?: number[];
  icon?: ReactNode;
  tone?: string;
}) {
  return (
    <div className="flex h-full flex-col gap-3 rounded-md border border-border-subtle bg-surface-card p-4 shadow-xs">
      <span className="flex items-center gap-2 text-[13px] font-semibold text-ink-700">
        {icon}
        {label}
      </span>
      <div className="flex items-end justify-between gap-3">
        <span className="tabular text-[28px] leading-8 font-bold tracking-[-0.02em] text-ink-900">{value}</span>
        {trend && trend.some((v) => v > 0) && <Sparkline values={trend} className={`h-8 w-24 ${tone}`} />}
      </div>
      {note && <span className="text-[13px] text-ink-500">{note}</span>}
    </div>
  );
}

export const TABLE_WRAP = "relative overflow-x-auto";
export const TH = "border-b border-border-subtle px-4 py-2.5 text-left text-[13px] font-semibold whitespace-nowrap text-ink-500";
export const TD = "px-4 py-3";

export function Pagination({ total, limit, offset, onChange }: {
  total: number;
  limit: number;
  offset: number;
  onChange: (offset: number) => void;
}) {
  if (total <= limit) return null;
  const from = offset + 1;
  const to = Math.min(offset + limit, total);
  const btn =
    "h-8 rounded-sm border border-border-subtle bg-surface-card px-3 text-[13px] font-semibold text-ink-900 shadow-xs transition-colors hover:bg-surface-page disabled:cursor-not-allowed disabled:opacity-50";
  return (
    <nav aria-label="Halaman" className="flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle px-4 py-3">
      <p className="m-0 text-[13px] text-ink-500">
        <span className="tabular">
          {from}–{to}
        </span>{" "}
        dari <span className="tabular">{total}</span>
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

export function Avatar({ text, size = "md" }: { text: string; size?: "sm" | "md" | "lg" }) {
  const cls = size === "lg" ? "size-12 text-base" : size === "sm" ? "size-7 text-xs" : "size-9 text-sm";
  return (
    <span aria-hidden="true" className={`grid shrink-0 place-items-center rounded-full bg-primary-100 font-bold text-primary-700 ${cls}`}>
      {text}
    </span>
  );
}

/** A labelled value in a definition list (metadata blocks). */
export function Meta({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-[13px] text-ink-500">{label}</dt>
      <dd className="m-0 text-sm font-medium text-ink-900">{children}</dd>
    </div>
  );
}
