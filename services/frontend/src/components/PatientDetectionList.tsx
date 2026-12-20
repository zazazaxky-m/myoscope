import { ChevronRight, CircleCheck, CircleX, Clock, Info, TriangleAlert, type LucideIcon } from "lucide-react";
import { Link } from "react-router";
import { formatDate, formatDuration } from "../lib/format";
import { labelMeta, type Tone } from "../lib/labels";
import type { Detection } from "../lib/types";
import { DetectionBadge, VerificationBadge, WaveOffIcon } from "./ui/Badge";

export function clock(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, "0")}.${String(d.getMinutes()).padStart(2, "0")}`;
}

const TILE: Record<Tone | "failed", { cls: string; icon: LucideIcon | typeof WaveOffIcon }> = {
  normal: { cls: "bg-normal-bg text-normal-fg", icon: CircleCheck },
  abnormal: { cls: "bg-abnormal-bg text-abnormal-fg", icon: TriangleAlert },
  poor: { cls: "bg-poor-bg text-poor-fg", icon: WaveOffIcon },
  pending: { cls: "bg-surface-page text-ink-700", icon: Clock },
  other: { cls: "bg-surface-sunken text-ink-700", icon: Info },
  failed: { cls: "bg-poor-bg text-poor-fg", icon: CircleX },
};

/** Coloured square with the result icon. Decorative: the badge next to it says the result in words. */
export function ResultTile({ d, size = "md" }: { d: Pick<Detection, "status" | "prediction">; size?: "sm" | "md" }) {
  const key = d.prediction ? labelMeta(d.prediction.label).tone : d.status === "failed" ? "failed" : "pending";
  const { cls, icon: Icon } = TILE[key];
  return (
    <span aria-hidden="true" className={`grid shrink-0 place-items-center rounded-sm ${size === "sm" ? "size-7" : "size-10"} ${cls}`}>
      <Icon className={size === "sm" ? "size-4" : "size-5"} strokeWidth={1.75} />
    </span>
  );
}

/** Patient's recordings as rows (inside a card). Status is icon + text, never colour alone. */
export function PatientDetectionList({ items }: { items: Detection[] }) {
  return (
    <ul className="m-0 list-none divide-y divide-border-subtle p-0">
      {items.map((d) => (
        <li key={d.id}>
          <Link
            to={`/pasien/hasil/${d.id}`}
            className="group flex items-center gap-4 px-5 py-3.5 text-ink-900 no-underline transition-colors hover:bg-surface-page hover:text-ink-900 max-sm:gap-3 max-sm:px-4"
          >
            <ResultTile d={d} />
            <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-6 gap-y-1.5">
              <span className="flex w-[190px] flex-col">
                <span className="text-sm font-semibold">{formatDate(d.created_at)}</span>
                <span className="tabular text-[13px] text-ink-500">
                  pukul {clock(d.created_at)}, {formatDuration(d.audio.duration_sec)}
                </span>
              </span>
              <span className="flex flex-wrap items-center gap-2">
                <DetectionBadge detection={d} />
                {d.status === "completed" && <VerificationBadge verified={d.verification.status === "verified"} />}
              </span>
            </span>
            <span className="inline-flex items-center gap-1 text-sm font-semibold text-primary-600">
              <span className="max-md:sr-only">Lihat hasil</span>
              <ChevronRight aria-hidden="true" className="size-[18px] transition-transform group-hover:translate-x-0.5" strokeWidth={1.75} />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
