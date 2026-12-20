import { AudioLines, ChevronRight } from "lucide-react";
import { Link } from "react-router";
import { formatDateTime, formatDuration } from "../lib/format";
import type { Detection } from "../lib/types";
import { DetectionBadge, VerificationBadge } from "./ui/Badge";

/** Patient's recordings as a list of rows (cards on phones). Status is icon + text, never colour alone. */
export function PatientDetectionList({ items }: { items: Detection[] }) {
  return (
    <ul className="m-0 flex list-none flex-col p-0">
      {items.map((d) => (
        <li key={d.id} className="border-b border-border-subtle last:border-b-0">
          <Link
            to={`/pasien/hasil/${d.id}`}
            className="group -mx-2 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md px-3 py-3.5 text-ink-900 no-underline transition-colors hover:bg-white/80 hover:text-ink-900"
          >
            <span
              aria-hidden="true"
              className="grid size-10 shrink-0 place-items-center rounded-full bg-linear-to-br from-primary-50 to-primary-100 text-primary-600 ring-1 ring-white max-sm:hidden"
            >
              <AudioLines className="size-5" strokeWidth={1.75} />
            </span>
            <span className="flex min-w-[160px] flex-1 flex-col">
              <span className="font-semibold">{formatDateTime(d.created_at)}</span>
              <span className="text-sm text-ink-500">{formatDuration(d.audio.duration_sec)}</span>
            </span>
            <span className="flex flex-wrap items-center gap-2">
              <DetectionBadge detection={d} />
              {d.verification.status === "verified" && <VerificationBadge verified />}
              {d.verification.status !== "verified" && d.status === "completed" && <VerificationBadge verified={false} />}
            </span>
            <span className="ml-auto inline-flex items-center gap-1 text-[15px] font-semibold text-primary-600">
              Lihat hasil
              <ChevronRight aria-hidden="true" className="size-[18px] transition-transform group-hover:translate-x-0.5" strokeWidth={1.75} />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
