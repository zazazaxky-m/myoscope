import { ChevronRight } from "lucide-react";
import { Link } from "react-router";
import { formatDate, formatDuration } from "../lib/format";
import type { Detection } from "../lib/types";
import { DetectionBadge, VerificationBadge } from "./ui/Badge";

function clock(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, "0")}.${String(d.getMinutes()).padStart(2, "0")}`;
}

/** Patient's recordings as rows. Status is icon + text, never colour alone. */
export function PatientDetectionList({ items }: { items: Detection[] }) {
  return (
    <ul className="m-0 list-none divide-y divide-border-subtle rounded-md border border-border-subtle bg-surface-card p-0">
      {items.map((d) => (
        <li key={d.id}>
          <Link
            to={`/pasien/hasil/${d.id}`}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-5 py-4 text-ink-900 no-underline hover:bg-surface-page hover:text-ink-900 max-sm:px-4 sm:grid-cols-[190px_minmax(0,1fr)_auto]"
          >
            <span className="flex flex-col">
              <span className="font-semibold">{formatDate(d.created_at)}</span>
              <span className="tabular text-sm text-ink-500">
                pukul {clock(d.created_at)}, {formatDuration(d.audio.duration_sec)}
              </span>
            </span>
            <span className="col-span-2 row-start-2 flex flex-wrap items-center gap-2 sm:col-span-1 sm:row-start-auto">
              <DetectionBadge detection={d} />
              {d.status === "completed" && <VerificationBadge verified={d.verification.status === "verified"} />}
            </span>
            <span className="col-start-2 row-start-1 inline-flex items-center gap-1 text-[15px] font-semibold text-primary-600 sm:col-start-auto sm:row-start-auto">
              <span className="max-sm:sr-only">Lihat hasil</span>
              <ChevronRight aria-hidden="true" className="size-5" strokeWidth={1.75} />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
