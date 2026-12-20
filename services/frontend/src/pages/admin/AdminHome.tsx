import { ChevronRight, CircleCheck, CircleDashed, CircleX, Clock, LoaderCircle, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { WaveOffIcon } from "../../components/ui/Badge";
import { Alert, Spinner } from "../../components/ui/Feedback";
import { PageHeader, SectionHeader } from "../../components/ui/Layout";
import { errorMessage } from "../../lib/errors";
import { useAdminUsers, useModels, useStats } from "../../lib/queries";

/** A ledger row: what on the left, how many on the right. */
function Row({ label, value, icon, to }: { label: string; value: ReactNode; icon?: ReactNode; to?: string }) {
  const body = (
    <>
      <span className="flex items-center gap-2.5 text-[15px] text-ink-900">
        {icon}
        {label}
      </span>
      <span className="flex items-center gap-2">
        <span className="tabular text-lg font-bold">{value}</span>
        {to && <ChevronRight aria-hidden="true" className="size-5 text-primary-600" strokeWidth={1.75} />}
      </span>
    </>
  );
  return (
    <li>
      {to ? (
        <Link to={to} className="flex items-center justify-between gap-4 px-5 py-3.5 font-normal text-ink-900 no-underline hover:bg-surface-page hover:text-ink-900">
          {body}
        </Link>
      ) : (
        <div className="flex items-center justify-between gap-4 px-5 py-3.5">{body}</div>
      )}
    </li>
  );
}

const LEDGER = "m-0 list-none divide-y divide-border-subtle rounded-md border border-border-subtle bg-surface-card p-0";
const ICON = "size-[18px] shrink-0";

export function AdminHome() {
  const stats = useStats();
  const doctors = useAdminUsers("doctors", "", "true", 0);
  const patients = useAdminUsers("patients", "", "true", 0);
  const models = useModels();
  const active = models.data?.models.find((m) => m.active);

  return (
    <>
      <PageHeader title="Ringkasan" subtitle="Keadaan akun, layanan AI, dan rekaman. Admin dapat membaca rekaman tetapi tidak memverifikasinya." />

      <div className="grid items-start gap-x-8 gap-y-8 lg:grid-cols-2">
        <section aria-labelledby="akun" className="flex flex-col gap-3">
          <SectionHeader id="akun" title="Akun aktif" />
          <ul className={LEDGER}>
            <Row label="Dokter" value={doctors.data?.total ?? "…"} to="/admin/dokter" />
            <Row label="Pasien" value={patients.data?.total ?? "…"} to="/admin/pasien" />
          </ul>
        </section>

        <section aria-labelledby="ai" className="flex flex-col gap-3">
          <SectionHeader id="ai" title="Layanan AI">
            <Link to="/admin/model">Detail model</Link>
          </SectionHeader>
          <div className="rounded-md border border-border-subtle bg-surface-card px-5 py-4">
            {models.isPending ? (
              <Spinner />
            ) : models.isError || !active ? (
              <p className="m-0 flex items-center gap-2 font-semibold text-danger-600">
                <CircleX aria-hidden="true" className={ICON} strokeWidth={1.75} /> Layanan AI tidak terjangkau. Unggahan tetap diterima dan dianalisis setelah layanan
                kembali.
              </p>
            ) : (
              <div className="flex flex-col gap-1">
                <p className="m-0 flex items-center gap-2 font-semibold">
                  {active.state === "ready" ? (
                    <CircleCheck aria-hidden="true" className={`${ICON} text-primary-600`} strokeWidth={1.75} />
                  ) : (
                    <LoaderCircle aria-hidden="true" className={`${ICON} animate-spin text-ink-500`} strokeWidth={1.75} />
                  )}
                  {active.state === "ready" ? "Siap menganalisis" : "Sedang memuat model"}
                </p>
                <p className="m-0 text-[15px] text-ink-700">
                  {active.name}, versi {active.version}. Lisensi {active.license}.
                </p>
              </div>
            )}
          </div>
        </section>
      </div>

      <section aria-labelledby="rekaman" className="flex flex-col gap-3">
        <SectionHeader id="rekaman" title="Rekaman">
          <Link to="/admin/rekaman">Lihat semua</Link>
        </SectionHeader>
        {stats.isPending ? (
          <Spinner />
        ) : stats.isError ? (
          <Alert tone="error">{errorMessage(stats.error)}</Alert>
        ) : (
          <div className="grid items-start gap-x-8 gap-y-4 lg:grid-cols-2">
            <ul className={LEDGER} aria-label="Menurut hasil AI">
              <Row label="Total rekaman" value={stats.data.total} />
              <Row label="Normal" value={stats.data.by_label.normal ?? 0} icon={<CircleCheck aria-hidden="true" className={`${ICON} text-normal-fg`} strokeWidth={1.75} />} />
              <Row label="Tidak normal" value={stats.data.by_label.abnormal ?? 0} icon={<TriangleAlert aria-hidden="true" className={`${ICON} text-abnormal-fg`} strokeWidth={1.75} />} />
              <Row label="Rekaman kurang jelas" value={stats.data.by_label.poor_quality ?? 0} icon={<WaveOffIcon className={`${ICON} text-poor-fg`} />} />
            </ul>
            <ul className={LEDGER} aria-label="Menurut status">
              <Row label="Belum ditinjau dokter" value={stats.data.unverified} icon={<CircleDashed aria-hidden="true" className={`${ICON} text-ink-700`} strokeWidth={1.75} />} />
              <Row label="Sedang dianalisis" value={stats.data.pending} icon={<Clock aria-hidden="true" className={`${ICON} text-ink-700`} strokeWidth={1.75} />} />
              <Row label="Tidak bisa dianalisis" value={stats.data.failed} icon={<CircleX aria-hidden="true" className={`${ICON} text-ink-700`} strokeWidth={1.75} />} />
            </ul>
          </div>
        )}
      </section>
    </>
  );
}
