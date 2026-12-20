import type { ReactNode } from "react";

/** A quiet surface: white, hairline border, no shadow. Hierarchy comes from spacing and type. */
export function Card({ children, className, as: Tag = "section", padding = "p-6 max-sm:p-4" }: {
  children: ReactNode;
  className?: string;
  as?: "section" | "div" | "article" | "aside";
  padding?: string;
}) {
  return <Tag className={`rounded-md border border-border-subtle bg-surface-card ${padding} ${className ?? ""}`}>{children}</Tag>;
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="flex max-w-[680px] flex-col gap-1.5">
        <h1 className="m-0 text-h1 tracking-[-0.02em] max-sm:text-[26px] max-sm:leading-[34px]">{title}</h1>
        {subtitle && <p className="m-0 text-ink-700">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

/** Section heading inside a page: title on the left, an optional link or control on the right. */
export function SectionHeader({ title, children, as: Tag = "h2", id }: { title: string; children?: ReactNode; as?: "h2" | "h3"; id?: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-3">
      <Tag id={id} className={`m-0 ${Tag === "h2" ? "text-xl leading-7 font-bold" : "text-h3"}`}>
        {title}
      </Tag>
      {children}
    </div>
  );
}

export const TABLE_WRAP = "relative overflow-x-auto rounded-md border border-border-subtle bg-surface-card";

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
    "h-9 rounded-sm border border-border-control bg-surface-card px-3 text-sm font-semibold text-primary-700 transition-colors hover:bg-primary-50 disabled:cursor-not-allowed disabled:opacity-50";
  return (
    <nav aria-label="Halaman" className="flex flex-wrap items-center justify-between gap-3">
      <p className="m-0 text-sm text-ink-700">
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

export function Avatar({ text, size = "md" }: { text: string; size?: "md" | "lg" }) {
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center rounded-full bg-primary-100 font-bold text-primary-700 ${
        size === "lg" ? "size-12 text-base" : "size-9 text-sm"
      }`}
    >
      {text}
    </span>
  );
}

/** A labelled value in a definition list (metadata blocks). */
export function Meta({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-sm text-ink-500">{label}</dt>
      <dd className="m-0 text-[15px] text-ink-900">{children}</dd>
    </div>
  );
}
