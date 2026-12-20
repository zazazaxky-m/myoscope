import { Clock3, Shirt, VolumeX } from "lucide-react";
import { Link } from "react-router";
import { PatientDetectionList } from "../../components/PatientDetectionList";
import { UploadPanel } from "../../components/UploadPanel";
import { Alert, Disclaimer, EmptyState, Spinner } from "../../components/ui/Feedback";
import { SectionHeader } from "../../components/ui/Layout";
import { useUser } from "../../lib/auth";
import { errorMessage } from "../../lib/errors";
import { useDetections, useStats } from "../../lib/queries";
import type { Stats } from "../../lib/types";

const TIPS = [
  { icon: VolumeX, title: "Tempat tenang", text: "Matikan kipas dan TV, dan jangan bicara saat merekam." },
  { icon: Shirt, title: "Langsung di kulit", text: "Tempelkan stetoskop ke dada, bukan di atas baju." },
  { icon: Clock3, title: "20–30 detik", text: "Paling sedikit 3 detik; 20–30 detik paling baik." },
];

/** One plain sentence instead of a row of number tiles. */
function summary(s: Stats): string {
  if (s.total === 0) return "Belum ada rekaman. Unggah rekaman pertama Anda di bawah.";
  const parts = [`Anda punya ${s.total} rekaman.`];
  const waiting = s.unverified - s.pending - s.failed;
  if (s.pending > 0) parts.push(`${s.pending} masih dianalisis.`);
  if (waiting > 0) parts.push(`${waiting} menunggu tinjauan dokter.`);
  else if (s.verified === s.total) parts.push("Semuanya sudah ditinjau dokter.");
  return parts.join(" ");
}

export function PatientHome() {
  const user = useUser();
  const stats = useStats();
  const recent = useDetections({ limit: 5 });
  const firstName = user.full_name.split(/\s+/)[0] ?? user.full_name;

  return (
    <>
      <div className="flex flex-col gap-1.5">
        <h1 className="m-0 text-h1 tracking-[-0.02em] max-sm:text-[26px] max-sm:leading-[34px]">Halo, {firstName}</h1>
        <p className="m-0 min-h-6 text-ink-700">{stats.data ? summary(stats.data) : " "}</p>
      </div>

      <section aria-labelledby="unggah" className="grid gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="flex min-w-0 flex-col gap-4">
          <h2 id="unggah" className="m-0 text-xl leading-7 font-bold">
            Unggah rekaman baru
          </h2>
          <UploadPanel resultPath={(id) => `/pasien/hasil/${id}`} />
        </div>
        <aside aria-labelledby="tips" className="flex flex-col gap-4 lg:border-l lg:border-border-subtle lg:pt-11 lg:pl-8">
          <h3 id="tips" className="m-0 text-h3">
            Agar rekaman jelas
          </h3>
          <ul className="m-0 flex list-none flex-col gap-4 p-0">
            {TIPS.map((t) => (
              <li key={t.title} className="grid grid-cols-[20px_1fr] gap-x-3">
                <t.icon aria-hidden="true" className="mt-0.5 size-5 text-primary-600" strokeWidth={1.75} />
                <span className="font-semibold">{t.title}</span>
                <span className="col-start-2 text-[15px] text-ink-700">{t.text}</span>
              </li>
            ))}
          </ul>
        </aside>
      </section>

      <section aria-labelledby="terakhir" className="flex flex-col gap-4">
        <SectionHeader id="terakhir" title="Rekaman terakhir">
          {recent.data && recent.data.total > 5 && <Link to="/pasien/riwayat">Lihat semua ({recent.data.total})</Link>}
        </SectionHeader>
        {recent.isPending ? (
          <Spinner />
        ) : recent.isError ? (
          <Alert tone="error">{errorMessage(recent.error)}</Alert>
        ) : recent.data.items.length === 0 ? (
          <div className="rounded-md border border-dashed border-border-control">
            <EmptyState title="Belum ada rekaman">Hasilnya akan muncul di sini setelah Anda mengunggah rekaman.</EmptyState>
          </div>
        ) : (
          <PatientDetectionList items={recent.data.items} />
        )}
      </section>

      <Disclaimer />
    </>
  );
}
