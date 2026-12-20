import { CircleCheck, CircleDashed, CircleX, FileAudio, LoaderCircle, Stethoscope, TriangleAlert, UserRound } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { WaveOffIcon } from "../../components/ui/Badge";
import { DailyBars } from "../../components/ui/Charts";
import { Alert, Spinner } from "../../components/ui/Feedback";
import { Card, CardHeader, PageHeader, StatCard } from "../../components/ui/Layout";
import { errorMessage } from "../../lib/errors";
import { useAdminUsers, useDetections, useModels, useStats } from "../../lib/queries";
import { dailyCounts } from "../../lib/series";

const ICON = "size-4";

function Share({ label, value, total, icon, bar }: { label: string; value: number; total: number; icon: ReactNode; bar: string }) {
  const pct = total > 0 ? Math.round((value / total) * 100) : 0;
  return (
    <li className="flex flex-col gap-1.5">
      <span className="flex items-center justify-between gap-3 text-sm">
        <span className="flex items-center gap-2 text-ink-900">
          {icon}
          {label}
        </span>
        <span className="tabular font-semibold text-ink-900">
          {value} <span className="font-normal text-ink-500">({pct}%)</span>
        </span>
      </span>
      <span aria-hidden="true" className="block h-1.5 overflow-hidden rounded-full bg-surface-sunken">
        <span className={`block h-full rounded-full ${bar}`} style={{ width: `${pct}%` }} />
      </span>
    </li>
  );
}

export function AdminHome() {
  const stats = useStats();
  const doctors = useAdminUsers("doctors", "", "true", 0);
  const patients = useAdminUsers("patients", "", "true", 0);
  const models = useModels();
  const recent = useDetections({ limit: 100 });
  const active = models.data?.models.find((m) => m.active);
  const days = dailyCounts(recent.data?.items ?? []);

  return (
    <>
      <PageHeader title="Ringkasan" subtitle="Keadaan akun, layanan AI, dan rekaman. Admin dapat membaca rekaman tetapi tidak memverifikasinya." />

      <section aria-label="Angka utama" className="grid grid-cols-2 gap-4 max-sm:gap-3 xl:grid-cols-4">
        <Link to="/admin/dokter" className="font-normal no-underline">
          <StatCard label="Dokter aktif" value={doctors.data?.total ?? "…"} icon={<Stethoscope aria-hidden="true" className={ICON} strokeWidth={2} />} note="Kelola akun dokter" />
        </Link>
        <Link to="/admin/pasien" className="font-normal no-underline">
          <StatCard label="Pasien aktif" value={patients.data?.total ?? "…"} icon={<UserRound aria-hidden="true" className={ICON} strokeWidth={2} />} note="Kelola akun pasien" />
        </Link>
        <StatCard
          label="Total rekaman"
          value={stats.data?.total ?? "…"}
          icon={<FileAudio aria-hidden="true" className={ICON} strokeWidth={2} />}
          trend={days.map((d) => d.total)}
          note="Unggahan 14 hari terakhir"
        />
        <StatCard
          label="Belum ditinjau dokter"
          value={stats.data?.unverified ?? "…"}
          icon={<CircleDashed aria-hidden="true" className={ICON} strokeWidth={2} />}
          note={stats.data ? `${stats.data.pending} sedang dianalisis` : undefined}
        />
      </section>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Card className="flex min-w-0 flex-col gap-4">
          <CardHeader title="Rekaman 14 hari terakhir" description="Jumlah per hari, menurut hasil AI." action={<Link to="/admin/rekaman" className="text-sm">Lihat semua</Link>} />
          {recent.isPending ? (
            <Spinner />
          ) : recent.isError ? (
            <Alert tone="error">{errorMessage(recent.error)}</Alert>
          ) : (
            <DailyBars days={days} caption={
              recent.data.total === 0
                ? "Belum ada rekaman."
                : recent.data.total > 100
                  ? "Dihitung dari 100 rekaman terbaru."
                  : `Dihitung dari ${recent.data.total} rekaman.`
            } />
          )}
        </Card>

        <div className="flex flex-col gap-5">
          <Card className="flex flex-col gap-3">
            <CardHeader title="Layanan AI" action={<Link to="/admin/model" className="text-sm">Detail</Link>} />
            {models.isPending ? (
              <Spinner />
            ) : models.isError || !active ? (
              <p className="m-0 flex items-start gap-2 text-sm font-semibold text-danger-600">
                <CircleX aria-hidden="true" className="mt-0.5 size-4 shrink-0" strokeWidth={2} />
                Layanan AI tidak terjangkau. Unggahan tetap diterima dan dianalisis setelah layanan kembali.
              </p>
            ) : (
              <div className="flex flex-col gap-1">
                <p className="m-0 flex items-center gap-2 text-sm font-semibold">
                  {active.state === "ready" ? (
                    <CircleCheck aria-hidden="true" className="size-4 text-primary-600" strokeWidth={2} />
                  ) : (
                    <LoaderCircle aria-hidden="true" className="size-4 animate-spin text-ink-500" strokeWidth={2} />
                  )}
                  {active.state === "ready" ? "Siap menganalisis" : "Sedang memuat model"}
                </p>
                <p className="m-0 text-[13px] text-ink-700">
                  {active.name}, versi {active.version}. Lisensi {active.license}.
                </p>
              </div>
            )}
          </Card>

          <Card className="flex flex-col gap-4">
            <CardHeader title="Menurut hasil AI" description={stats.data ? `${stats.data.total} rekaman` : undefined} />
            {stats.isPending ? (
              <Spinner />
            ) : stats.isError ? (
              <Alert tone="error">{errorMessage(stats.error)}</Alert>
            ) : (
              <ul className="m-0 flex list-none flex-col gap-3.5 p-0">
                <Share
                  label="Normal"
                  value={stats.data.by_label.normal ?? 0}
                  total={stats.data.total}
                  bar="bg-normal-bar"
                  icon={<CircleCheck aria-hidden="true" className={`${ICON} text-normal-fg`} strokeWidth={2} />}
                />
                <Share
                  label="Tidak normal"
                  value={stats.data.by_label.abnormal ?? 0}
                  total={stats.data.total}
                  bar="bg-abnormal-bar"
                  icon={<TriangleAlert aria-hidden="true" className={`${ICON} text-abnormal-fg`} strokeWidth={2} />}
                />
                <Share
                  label="Rekaman kurang jelas"
                  value={stats.data.by_label.poor_quality ?? 0}
                  total={stats.data.total}
                  bar="bg-poor-bar"
                  icon={<WaveOffIcon className={`${ICON} text-poor-fg`} />}
                />
                <Share
                  label="Tidak bisa dianalisis"
                  value={stats.data.failed}
                  total={stats.data.total}
                  bar="bg-ink-500"
                  icon={<CircleX aria-hidden="true" className={`${ICON} text-ink-700`} strokeWidth={2} />}
                />
              </ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
