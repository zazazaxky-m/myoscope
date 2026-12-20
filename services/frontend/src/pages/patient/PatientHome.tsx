import { CircleCheck, CircleDashed, Clock3, Shirt, TriangleAlert, VolumeX } from "lucide-react";
import { Link } from "react-router";
import { PatientDetectionList } from "../../components/PatientDetectionList";
import { UploadPanel } from "../../components/UploadPanel";
import { Alert, Disclaimer, EmptyState, Spinner } from "../../components/ui/Feedback";
import { Card, StatCard } from "../../components/ui/Layout";
import { useUser } from "../../lib/auth";
import { errorMessage } from "../../lib/errors";
import { useDetections, useStats } from "../../lib/queries";

const TIPS = [
  { icon: VolumeX, title: "Tempat tenang", text: "Matikan kipas dan TV, jangan bicara saat merekam." },
  { icon: Shirt, title: "Kulit langsung", text: "Tempelkan stetoskop ke kulit, bukan di atas baju." },
  { icon: Clock3, title: "10–60 detik", text: "Rekam minimal 3 detik; 20–30 detik paling baik." },
];

export function PatientHome() {
  const user = useUser();
  const stats = useStats();
  const recent = useDetections({ limit: 5 });
  const firstName = user.full_name.split(/\s+/)[0] ?? user.full_name;

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-h1 max-sm:text-[26px] max-sm:leading-[34px]">Halo, {firstName}</h1>
        <p className="m-0 text-ink-700">Rekam dan unggah suara jantung Anda. Dokter akan meninjau setiap hasil.</p>
      </div>

      <Card padding="p-7 max-sm:p-4">
        <div className="flex flex-wrap gap-8 max-sm:gap-6">
          <div className="flex min-w-0 flex-[3_1_420px] flex-col gap-4 max-sm:basis-full">
            <h2 className="m-0 text-h2 max-sm:text-xl">Unggah rekaman baru</h2>
            <UploadPanel resultPath={(id) => `/pasien/hasil/${id}`} />
          </div>
          <div className="flex flex-[2_1_260px] flex-col gap-4">
            <h3 className="m-0 text-h3">Cara merekam yang baik</h3>
            <ul className="m-0 flex list-none flex-col gap-4 p-0">
              {TIPS.map((t) => (
                <li key={t.title} className="flex items-start gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary-100 text-primary-700">
                    <t.icon aria-hidden="true" className="size-5" strokeWidth={1.75} />
                  </span>
                  <span className="flex flex-col">
                    <span className="font-semibold">{t.title}</span>
                    <span className="text-[15px] text-ink-700">{t.text}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Card>

      {stats.data && stats.data.total > 0 && (
        <section aria-label="Ringkasan" className="grid grid-cols-4 gap-4 max-lg:grid-cols-2 max-sm:gap-3">
          <StatCard label="Total rekaman" value={stats.data.total} />
          <StatCard
            label="Normal"
            value={stats.data.by_label.normal ?? 0}
            tone="text-normal-fg"
            icon={<CircleCheck aria-hidden="true" className="size-4" strokeWidth={1.75} />}
          />
          <StatCard
            label="Tidak normal"
            value={stats.data.by_label.abnormal ?? 0}
            tone="text-abnormal-fg"
            icon={<TriangleAlert aria-hidden="true" className="size-4" strokeWidth={1.75} />}
          />
          <StatCard
            label="Belum ditinjau dokter"
            value={stats.data.unverified}
            icon={<CircleDashed aria-hidden="true" className="size-4" strokeWidth={1.75} />}
          />
        </section>
      )}

      <Card>
        <div className="mb-2 flex items-center justify-between gap-3">
          <h2 className="m-0 text-h2 max-sm:text-xl">Rekaman terakhir</h2>
          {recent.data && recent.data.total > 0 && <Link to="/pasien/riwayat">Lihat semua</Link>}
        </div>
        {recent.isPending ? (
          <Spinner />
        ) : recent.isError ? (
          <Alert tone="error">{errorMessage(recent.error)}</Alert>
        ) : recent.data.items.length === 0 ? (
          <EmptyState title="Belum ada rekaman">Unggah rekaman pertama Anda di atas. Hasilnya akan muncul di sini.</EmptyState>
        ) : (
          <PatientDetectionList items={recent.data.items} />
        )}
      </Card>

      <Disclaimer />
    </>
  );
}
