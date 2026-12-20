import { ChevronRight, CircleDashed, Clock, ShieldCheck, TriangleAlert, X } from "lucide-react";
import { Link, useSearchParams } from "react-router";
import { DetectionBadge, VerificationBadge } from "../../components/ui/Badge";
import { DailyBars } from "../../components/ui/Charts";
import { Alert, EmptyState, Spinner } from "../../components/ui/Feedback";
import { SelectField } from "../../components/ui/Field";
import { FilterChips } from "../../components/ui/FilterChips";
import { Avatar, Card, CardHeader, PageHeader, Pagination, StatCard, TABLE_WRAP, TD, TH } from "../../components/ui/Layout";
import { useUser } from "../../lib/auth";
import { errorMessage } from "../../lib/errors";
import { ageFrom, formatDateTime, formatDuration, formatPercent, initials } from "../../lib/format";
import { useDetections, usePatient, usePatientsByIds, useStats } from "../../lib/queries";
import { dailyCounts } from "../../lib/series";
import type { Detection, DetectionFilters, User } from "../../lib/types";

const LIMIT = 20;

type Mode = "queue" | "all";

const SEX: Record<string, string> = { male: "L", female: "P" };

export function patientSummary(u: User | undefined): string {
  if (!u) return "";
  const parts: string[] = [];
  if (u.patient?.sex) parts.push(SEX[u.patient.sex] ?? "");
  const age = ageFrom(u.patient?.date_of_birth);
  if (age !== null) parts.push(`${age} th`);
  return parts.filter(Boolean).join(", ");
}

function confidence(d: Detection): string {
  if (!d.prediction) return "";
  const p = d.prediction.probabilities[d.prediction.label];
  return p === undefined ? "" : formatPercent(p);
}

const ICON = "size-4";

export function DetectionList({ mode }: { mode: Mode }) {
  const user = useUser();
  const base = user.role === "admin" ? "/admin" : "/dokter";
  const [params, setParams] = useSearchParams();
  const defaultVerification = mode === "queue" ? "unverified" : "";
  const rawVerification = params.get("verifikasi");
  const verification = rawVerification === null ? defaultVerification : rawVerification === "semua" ? "" : rawVerification;
  const label = params.get("hasil") ?? "";
  const status = params.get("status") ?? "";
  const patientId = params.get("pasien") ?? "";
  const offset = Number(params.get("dari") ?? 0) || 0;

  const filters: DetectionFilters = {
    verification_status: (verification || undefined) as DetectionFilters["verification_status"],
    label: label || undefined,
    status: (status || undefined) as DetectionFilters["status"],
    patient_id: patientId || undefined,
    limit: LIMIT,
    offset,
  };
  const list = useDetections(filters);
  const stats = useStats(patientId || undefined);
  const abnormalOpen = useDetections({ label: "abnormal", verification_status: "unverified", patient_id: patientId || undefined, limit: 1 });
  // Latest 100 recordings: enough for a two-week picture (the API pages at 100).
  const recent = useDetections({ patient_id: patientId || undefined, limit: 100 });
  const names = usePatientsByIds(list.data?.items.map((d) => d.patient_id) ?? []);
  const selectedPatient = usePatient(patientId || undefined);

  const update = (next: Record<string, string>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) {
      if (v !== "") p.set(k, v);
      else p.delete(k);
    }
    p.delete("dari");
    if (next.dari) p.set("dari", next.dari);
    setParams(p, { replace: true });
  };

  const title = mode === "queue" ? "Antrean tinjauan" : user.role === "admin" ? "Rekaman" : "Semua rekaman";
  const subtitle =
    mode === "queue"
      ? "Rekaman yang belum ditinjau dokter, yang terbaru di atas."
      : user.role === "admin"
        ? "Semua rekaman pasien. Admin hanya dapat membaca."
        : "Semua rekaman pasien, yang terbaru di atas.";
  const abnormalWaiting = abnormalOpen.data?.total ?? 0;
  const showTriage = mode === "queue" && user.role === "doctor" && abnormalWaiting > 0 && label !== "abnormal";
  const days = dailyCounts(recent.data?.items ?? []);

  return (
    <>
      <PageHeader title={title} subtitle={subtitle} />

      {stats.data && (
        <section aria-label="Ringkasan" className="grid grid-cols-2 gap-4 max-sm:gap-3 xl:grid-cols-4">
          <StatCard
            label="Belum ditinjau"
            value={stats.data.unverified}
            icon={<CircleDashed aria-hidden="true" className={ICON} strokeWidth={2} />}
            trend={days.map((d) => d.total)}
            note="Unggahan 14 hari terakhir"
          />
          <StatCard
            label="Tidak normal, belum ditinjau"
            value={abnormalOpen.data?.total ?? "…"}
            icon={<TriangleAlert aria-hidden="true" className={`${ICON} text-abnormal-fg`} strokeWidth={2} />}
            trend={days.map((d) => d.counts.abnormal)}
            tone="text-abnormal-bar"
            note="Prioritaskan untuk ditinjau"
          />
          <StatCard
            label="Sudah ditinjau"
            value={stats.data.verified}
            icon={<ShieldCheck aria-hidden="true" className={`${ICON} text-primary-600`} strokeWidth={2} />}
            note={`dari ${stats.data.total} rekaman`}
          />
          <StatCard
            label="Sedang dianalisis"
            value={stats.data.pending}
            icon={<Clock aria-hidden="true" className={ICON} strokeWidth={2} />}
            note={stats.data.failed > 0 ? `${stats.data.failed} tidak bisa dianalisis` : "Biasanya selesai dalam detik"}
          />
        </section>
      )}

      {showTriage && (
        <div role="status" className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md border border-abnormal-border bg-abnormal-bg px-4 py-3 text-sm text-abnormal-fg">
          <TriangleAlert aria-hidden="true" className="size-[18px] shrink-0" strokeWidth={2} />
          <span className="flex-1">
            <strong className="tabular">{abnormalWaiting}</strong> rekaman dengan hasil AI tidak normal belum ditinjau.
          </span>
          <button
            type="button"
            onClick={() => update({ hasil: "abnormal", verifikasi: "" })}
            className="h-8 rounded-sm border border-abnormal-border bg-surface-card px-3 text-[13px] font-semibold text-abnormal-fg shadow-xs hover:bg-white"
          >
            Tampilkan dulu
          </button>
        </div>
      )}

      {mode === "all" && recent.data && (
        <Card className="flex flex-col gap-4">
          <CardHeader title="Rekaman 14 hari terakhir" description="Jumlah per hari, menurut hasil AI." />
          <DailyBars
            days={days}
            caption={
              recent.data.total === 0
                ? "Belum ada rekaman."
                : recent.data.total > 100
                  ? "Dihitung dari 100 rekaman terbaru."
                  : `Dihitung dari ${recent.data.total} rekaman.`
            }
          />
        </Card>
      )}

      <Card padding="p-0" as="section" className="overflow-hidden">
        <h2 className="sr-only">Daftar rekaman</h2>
        <div className="flex flex-wrap items-end justify-between gap-3 px-4 py-3.5">
          <FilterChips
            label="Status verifikasi"
            value={verification}
            onChange={(v) => update({ verifikasi: v === defaultVerification ? "" : v || "semua" })}
            options={[
              { value: "unverified", text: "Belum ditinjau", count: stats.data?.unverified },
              { value: "verified", text: "Sudah ditinjau", count: stats.data?.verified },
              { value: "", text: "Semua", count: stats.data?.total },
            ]}
          />
          <div className="flex flex-wrap items-end gap-3 max-sm:w-full">
            <div className="w-[190px] max-sm:flex-1">
              <SelectField label="Hasil AI" value={label} onChange={(e) => update({ hasil: e.target.value })}>
                <option value="">Semua hasil</option>
                <option value="normal">Normal</option>
                <option value="abnormal">Tidak normal</option>
                <option value="poor_quality">Rekaman kurang jelas</option>
              </SelectField>
            </div>
            <div className="w-[170px] max-sm:flex-1">
              <SelectField label="Analisis" value={status} onChange={(e) => update({ status: e.target.value })}>
                <option value="">Semua</option>
                <option value="completed">Selesai</option>
                <option value="pending">Sedang dianalisis</option>
                <option value="failed">Tidak bisa dianalisis</option>
              </SelectField>
            </div>
          </div>
        </div>

        {patientId && (
          <p className="m-0 flex flex-wrap items-center gap-2 border-t border-border-subtle px-4 py-2.5 text-sm">
            Hanya rekaman milik
            <span className="inline-flex h-7 items-center gap-1 rounded-full border border-border-subtle bg-surface-page pr-1 pl-3 font-semibold">
              {selectedPatient.data?.full_name ?? "pasien ini"}
              <button
                type="button"
                onClick={() => update({ pasien: "" })}
                aria-label="Hapus filter pasien"
                className="grid size-6 place-items-center rounded-full hover:bg-surface-sunken"
              >
                <X aria-hidden="true" className="size-3.5" />
              </button>
            </span>
          </p>
        )}

        <div className="border-t border-border-subtle">
          {list.isPending ? (
            <div className="px-4">
              <Spinner />
            </div>
          ) : list.isError ? (
            <div className="p-4">
              <Alert tone="error">{errorMessage(list.error)}</Alert>
            </div>
          ) : list.data.items.length === 0 ? (
            <EmptyState title={mode === "queue" && verification === "unverified" ? "Semua rekaman sudah ditinjau" : "Tidak ada rekaman"}>
              {mode === "queue" && verification === "unverified" ? "Rekaman baru akan muncul di sini." : "Ubah filter untuk melihat rekaman lain."}
            </EmptyState>
          ) : (
            <>
              {/* Phones: one row per recording */}
              <ul className="m-0 list-none divide-y divide-border-subtle p-0 md:hidden">
                {list.data.items.map((d) => {
                  const p = names.data?.get(d.patient_id);
                  return (
                    <li key={d.id}>
                      <Link to={`${base}/rekaman/${d.id}`} className="flex flex-col gap-2 px-4 py-3.5 text-ink-900 no-underline hover:bg-surface-page hover:text-ink-900">
                        <span className="flex items-center gap-3">
                          <Avatar text={initials(p?.full_name ?? "?")} size="sm" />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-semibold">{p?.full_name ?? (names.isPending ? "Memuat…" : "Pasien")}</span>
                            <span className="tabular text-[13px] text-ink-500">
                              {formatDateTime(d.created_at)}, {formatDuration(d.audio.duration_sec)}
                            </span>
                          </span>
                          <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-ink-500" strokeWidth={1.75} />
                        </span>
                        <span className="flex flex-wrap items-center gap-2 pl-10">
                          <DetectionBadge detection={d} />
                          {d.prediction && <span className="tabular text-[13px] font-semibold text-ink-700">{confidence(d)}</span>}
                          <VerificationBadge verified={d.verification.status === "verified"} short />
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
              <div className={`${TABLE_WRAP} max-md:hidden`}>
                <table className="w-full min-w-[720px] border-collapse text-sm">
                  <caption className="sr-only">{title}</caption>
                  <thead>
                    <tr className="bg-surface-page">
                      <th scope="col" className={TH}>
                        Pasien
                      </th>
                      <th scope="col" className={TH}>
                        Diunggah
                      </th>
                      <th scope="col" className={TH}>
                        Durasi
                      </th>
                      <th scope="col" className={TH}>
                        Hasil AI
                      </th>
                      <th scope="col" className={TH}>
                        Verifikasi
                      </th>
                      <th scope="col" className={TH}>
                        <span className="sr-only">Aksi</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.data.items.map((d) => {
                      const p = names.data?.get(d.patient_id);
                      const abnormal = d.prediction?.label === "abnormal" && d.verification.status !== "verified";
                      return (
                        <tr
                          key={d.id}
                          className={`group border-b border-border-subtle transition-colors last:border-b-0 hover:bg-surface-page ${
                            abnormal ? "shadow-[inset_3px_0_0_var(--color-abnormal-bar)]" : ""
                          }`}
                        >
                          <td className={TD}>
                            <span className="flex items-center gap-3">
                              <Avatar text={initials(p?.full_name ?? "?")} size="sm" />
                              <span className="flex flex-col">
                                <span className="font-semibold whitespace-nowrap text-ink-900">{p?.full_name ?? (names.isPending ? "Memuat…" : "Pasien")}</span>
                                {p && patientSummary(p) && <span className="text-[13px] text-ink-500">{patientSummary(p)}</span>}
                              </span>
                            </span>
                          </td>
                          <td className={`${TD} tabular whitespace-nowrap text-ink-700`}>{formatDateTime(d.created_at)}</td>
                          <td className={`${TD} tabular whitespace-nowrap text-ink-700`}>{formatDuration(d.audio.duration_sec)}</td>
                          <td className={TD}>
                            <span className="flex items-center gap-2">
                              <DetectionBadge detection={d} />
                              {d.prediction && <span className="tabular text-[13px] font-semibold text-ink-700">{confidence(d)}</span>}
                            </span>
                          </td>
                          <td className={TD}>
                            <VerificationBadge verified={d.verification.status === "verified"} short />
                          </td>
                          <td className={`${TD} text-right`}>
                            <Link
                              to={`${base}/rekaman/${d.id}`}
                              className="inline-flex h-8 items-center gap-1 rounded-sm border border-border-subtle bg-surface-card px-3 text-[13px] whitespace-nowrap text-ink-900 no-underline shadow-xs hover:bg-surface-page hover:text-ink-900"
                            >
                              {user.role === "admin" ? "Lihat" : "Tinjau"}
                              <span className="sr-only">
                                {" "}
                                rekaman {p?.full_name ?? ""} {formatDateTime(d.created_at)}
                              </span>
                              <ChevronRight aria-hidden="true" className="size-3.5" strokeWidth={2} />
                            </Link>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <Pagination total={list.data.total} limit={LIMIT} offset={offset} onChange={(o) => update({ dari: o ? String(o) : "" })} />
            </>
          )}
        </div>
      </Card>
    </>
  );
}
