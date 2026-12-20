import { ArrowRight, Clock3, Shirt, VolumeX } from "lucide-react";
import { Link } from "react-router";
import { clock, PatientDetectionList, ResultTile } from "../../components/PatientDetectionList";
import { UploadPanel } from "../../components/UploadPanel";
import { DetectionBadge, VerificationBadge } from "../../components/ui/Badge";
import { Alert, Disclaimer, EmptyState, Spinner } from "../../components/ui/Feedback";
import { Card, CardHeader, PageHeader } from "../../components/ui/Layout";
import { useUser } from "../../lib/auth";
import { errorMessage } from "../../lib/errors";
import { formatDate } from "../../lib/format";
import { labelMeta } from "../../lib/labels";
import { useDetections, useStats } from "../../lib/queries";
import type { Detection, Stats } from "../../lib/types";

const TIPS = [
  { icon: VolumeX, title: "Tempat tenang", text: "Matikan kipas dan TV, dan jangan bicara saat merekam." },
  { icon: Shirt, title: "Langsung di kulit", text: "Tempelkan stetoskop ke dada, bukan di atas baju." },
  { icon: Clock3, title: "20–30 detik", text: "Paling sedikit 3 detik; 20–30 detik paling baik." },
];

function summary(s: Stats): string {
  if (s.total === 0) return "Belum ada rekaman. Mulai dengan mengunggah rekaman pertama Anda.";
  const parts = [`Anda punya ${s.total} rekaman.`];
  const waiting = s.unverified - s.pending - s.failed;
  if (s.pending > 0) parts.push(`${s.pending} masih dianalisis.`);
  if (waiting > 0) parts.push(`${waiting} menunggu tinjauan dokter.`);
  else if (s.verified === s.total) parts.push("Semuanya sudah ditinjau dokter.");
  return parts.join(" ");
}

function LatestResult({ d }: { d: Detection }) {
  const meta = d.prediction ? labelMeta(d.prediction.label) : null;
  return (
    <Card className="flex flex-col gap-4">
      <CardHeader title="Hasil terakhir" description={`${formatDate(d.created_at)}, pukul ${clock(d.created_at)}`} />
      <div className="flex items-center gap-3">
        <ResultTile d={d} />
        <div className="flex flex-wrap gap-2">
          <DetectionBadge detection={d} />
          {d.status === "completed" && <VerificationBadge verified={d.verification.status === "verified"} />}
        </div>
      </div>
      {meta && <p className="m-0 text-sm text-ink-700">{meta.headline}</p>}
      <Link to={`/pasien/hasil/${d.id}`} className="inline-flex items-center gap-1.5 self-start text-sm">
        Buka hasil <ArrowRight aria-hidden="true" className="size-4" strokeWidth={2} />
      </Link>
    </Card>
  );
}

/** The last results as a row of small tiles, oldest on the left: a pattern at a glance. */
function ResultStrip({ items }: { items: Detection[] }) {
  const ordered = [...items].reverse();
  return (
    <Card className="flex flex-col gap-3">
      <CardHeader title="Pola hasil" description={`${items.length} rekaman terakhir, dari yang terlama`} />
      <ol className="m-0 flex list-none flex-wrap gap-1.5 p-0">
        {ordered.map((d) => (
          <li key={d.id}>
            <Link to={`/pasien/hasil/${d.id}`} className="block rounded-sm" title={`${formatDate(d.created_at)}: ${d.prediction ? labelMeta(d.prediction.label).text : "belum ada hasil"}`}>
              <ResultTile d={d} size="sm" />
              <span className="sr-only">
                {formatDate(d.created_at)}: {d.prediction ? labelMeta(d.prediction.label).text : d.status === "failed" ? "tidak bisa dianalisis" : "sedang dianalisis"}
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </Card>
  );
}

export function PatientHome() {
  const user = useUser();
  const stats = useStats();
  const recent = useDetections({ limit: 10 });
  const firstName = user.full_name.split(/\s+/)[0] ?? user.full_name;
  const items = recent.data?.items ?? [];

  return (
    <>
      <PageHeader title={`Halo, ${firstName}`} subtitle={stats.data ? summary(stats.data) : " "} />

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Card className="flex min-w-0 flex-col gap-4">
          <CardHeader id="unggah" title="Unggah rekaman baru" description="Hasil awal AI muncul dalam beberapa detik, lalu dokter meninjaunya." />
          <UploadPanel resultPath={(id) => `/pasien/hasil/${id}`} />
        </Card>
        <div className="flex flex-col gap-5">
          {items[0] && <LatestResult d={items[0]} />}
          {items.length > 1 && <ResultStrip items={items} />}
          <Card className="flex flex-col gap-4">
            <CardHeader title="Agar rekaman jelas" />
            <ul className="m-0 flex list-none flex-col gap-3.5 p-0">
              {TIPS.map((t) => (
                <li key={t.title} className="grid grid-cols-[32px_1fr] gap-x-3">
                  <span className="row-span-2 grid size-8 place-items-center rounded-sm bg-primary-50 text-primary-600">
                    <t.icon aria-hidden="true" className="size-[18px]" strokeWidth={1.75} />
                  </span>
                  <span className="text-sm font-semibold">{t.title}</span>
                  <span className="text-[13px] leading-5 text-ink-700">{t.text}</span>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>

      <Card padding="p-0" className="overflow-hidden">
        <div className="px-5 pt-4 pb-3 max-sm:px-4">
          <CardHeader
            id="terakhir"
            title="Rekaman terakhir"
            action={recent.data && recent.data.total > 5 ? <Link to="/pasien/riwayat" className="text-sm">Lihat semua ({recent.data.total})</Link> : undefined}
          />
        </div>
        {recent.isPending ? (
          <div className="px-5">
            <Spinner />
          </div>
        ) : recent.isError ? (
          <div className="px-5 pb-5">
            <Alert tone="error">{errorMessage(recent.error)}</Alert>
          </div>
        ) : items.length === 0 ? (
          <EmptyState title="Belum ada rekaman">Hasilnya akan muncul di sini setelah Anda mengunggah rekaman.</EmptyState>
        ) : (
          <div className="border-t border-border-subtle">
            <PatientDetectionList items={items.slice(0, 5)} />
          </div>
        )}
      </Card>

      <Disclaimer />
    </>
  );
}
