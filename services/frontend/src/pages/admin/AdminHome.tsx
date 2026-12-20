import { CircleCheck, CircleDashed, Clock, FileAudio, Stethoscope, TriangleAlert, UserRound } from "lucide-react";
import { Link } from "react-router";
import { Alert, Spinner } from "../../components/ui/Feedback";
import { PageHeader, StatCard } from "../../components/ui/Layout";
import { errorMessage } from "../../lib/errors";
import { useAdminUsers, useModels, useStats } from "../../lib/queries";

export function AdminHome() {
  const stats = useStats();
  const doctors = useAdminUsers("doctors", "", "true", 0);
  const patients = useAdminUsers("patients", "", "true", 0);
  const models = useModels();
  const active = models.data?.models.find((m) => m.active);

  return (
    <>
      <PageHeader title="Ringkasan" subtitle="Keadaan layanan dan akun. Admin dapat membaca rekaman tetapi tidak memverifikasi." />
      <section aria-label="Akun" className="grid grid-cols-3 gap-4 max-lg:grid-cols-2 max-sm:gap-3">
        <Link to="/admin/dokter" className="no-underline">
          <StatCard label="Dokter aktif" value={doctors.data?.total ?? "—"} icon={<Stethoscope aria-hidden="true" className="size-4" strokeWidth={1.75} />} />
        </Link>
        <Link to="/admin/pasien" className="no-underline">
          <StatCard label="Pasien aktif" value={patients.data?.total ?? "—"} icon={<UserRound aria-hidden="true" className="size-4" strokeWidth={1.75} />} />
        </Link>
        <Link to="/admin/model" className="no-underline max-lg:col-span-2">
          <StatCard
            label="Model AI aktif"
            value={active ? active.version : "—"}
            hint={active ? `${active.name} · ${active.state === "ready" ? "siap" : active.state}` : models.isError ? "layanan AI tidak terjangkau" : undefined}
          />
        </Link>
      </section>
      <h2 className="m-0 text-h2">Rekaman</h2>
      {stats.isPending ? (
        <Spinner />
      ) : stats.isError ? (
        <Alert tone="error">{errorMessage(stats.error)}</Alert>
      ) : (
        <section aria-label="Statistik rekaman" className="grid grid-cols-3 gap-4 max-lg:grid-cols-2 max-sm:gap-3">
          <StatCard label="Total rekaman" value={stats.data.total} icon={<FileAudio aria-hidden="true" className="size-4" strokeWidth={1.75} />} />
          <StatCard label="Normal" value={stats.data.by_label.normal ?? 0} tone="text-normal-fg" icon={<CircleCheck aria-hidden="true" className="size-4" strokeWidth={1.75} />} />
          <StatCard
            label="Tidak normal"
            value={stats.data.by_label.abnormal ?? 0}
            tone="text-abnormal-fg"
            icon={<TriangleAlert aria-hidden="true" className="size-4" strokeWidth={1.75} />}
          />
          <StatCard label="Belum ditinjau" value={stats.data.unverified} icon={<CircleDashed aria-hidden="true" className="size-4" strokeWidth={1.75} />} />
          <StatCard label="Sedang dianalisis" value={stats.data.pending} icon={<Clock aria-hidden="true" className="size-4" strokeWidth={1.75} />} />
          <StatCard label="Gagal dianalisis" value={stats.data.failed} hint="Rekaman tetap tersimpan" />
        </section>
      )}
    </>
  );
}
