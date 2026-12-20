import { CircleAlert, Clock, Info, LoaderCircle } from "lucide-react";
import type { ReactNode } from "react";
import { DISCLAIMER } from "../../lib/labels";
import { HeartTrace } from "./Layout";

/** Required on every result page, right under the result (not in a footer). */
export function Disclaimer({ compact }: { compact?: boolean }) {
  return (
    <p
      role="note"
      className={`m-0 flex items-start gap-3 rounded-md border border-warning-border bg-warning-bg font-medium text-warning-fg shadow-[inset_0_1px_0_rgba(255,255,255,0.6)] ${
        compact ? "px-3.5 py-3 text-[15px] leading-[22px]" : "px-4 py-3.5 text-[15px] leading-[22px]"
      }`}
    >
      <Info aria-hidden="true" className="mt-px size-5 shrink-0" strokeWidth={1.75} />
      <span>{DISCLAIMER}</span>
    </p>
  );
}

export function Alert({ tone = "info", children, title }: { tone?: "info" | "error" | "pending"; children: ReactNode; title?: string }) {
  const styles = {
    info: "bg-primary-50 text-primary-700",
    pending: "bg-primary-50 text-primary-700",
    error: "bg-danger-50 text-danger-600",
  }[tone];
  const Icon = tone === "error" ? CircleAlert : tone === "pending" ? Clock : Info;
  return (
    <div role={tone === "error" ? "alert" : "status"} className={`flex items-start gap-3 rounded-md px-4 py-3.5 text-[15px] leading-[22px] ${styles}`}>
      <Icon aria-hidden="true" className="mt-px size-5 shrink-0" strokeWidth={1.75} />
      <div>
        {title && <p className="m-0 font-semibold">{title}</p>}
        <div>{children}</div>
      </div>
    </div>
  );
}

export function Spinner({ label = "Memuat…" }: { label?: string }) {
  return (
    <div role="status" className="flex items-center gap-2 py-6 text-ink-500">
      <LoaderCircle aria-hidden="true" className="size-5 animate-spin" strokeWidth={1.75} />
      <span>{label}</span>
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-10 text-center">
      <span className="grid h-16 w-44 place-items-center rounded-full bg-linear-to-r from-transparent via-primary-50 to-transparent">
        <HeartTrace className="h-10 w-40 text-aqua-300" />
      </span>
      <p className="m-0 text-h3">{title}</p>
      {children && <div className="max-w-md text-ink-700">{children}</div>}
    </div>
  );
}
