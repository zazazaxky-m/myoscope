import { ChevronRight, TriangleAlert, X } from "lucide-react";
import { Link, useSearchParams } from "react-router";
import { DetectionBadge, VerificationBadge } from "../../components/ui/Badge";
import { Alert, EmptyState, Spinner } from "../../components/ui/Feedback";
import { SelectField } from "../../components/ui/Field";
import { FilterChips } from "../../components/ui/FilterChips";
import { PageHeader, Pagination, TABLE_WRAP } from "../../components/ui/Layout";
import { useUser } from "../../lib/auth";
import { errorMessage } from "../../lib/errors";
import { ageFrom, formatDateTime, formatDuration, formatPercent } from "../../lib/format";
import { useDetections, usePatient, usePatientsByIds, useStats } from "../../lib/queries";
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

const TH = "border-b border-border-subtle bg-surface-page px-4 py-3 text-left font-semibold whitespace-nowrap text-ink-700";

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

  return (
    <>
      <PageHeader title={title} subtitle={subtitle} />

      {showTriage && (
        <div role="status" className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-sm border border-abnormal-border bg-abnormal-bg px-4 py-3 text-[15px] text-abnormal-fg">
          <TriangleAlert aria-hidden="true" className="size-5 shrink-0" strokeWidth={1.75} />
          <span className="flex-1">
            <strong className="tabular">{abnormalWaiting}</strong> rekaman dengan hasil AI tidak normal belum ditinjau.
          </span>
          <button
            type="button"
            onClick={() => update({ hasil: "abnormal", verifikasi: "" })}
            className="h-9 rounded-sm border border-abnormal-fg/40 bg-surface-card px-3 text-sm font-semibold text-abnormal-fg hover:bg-white"
          >
            Tampilkan dulu
          </button>
        </div>
      )}

      <section aria-label="Daftar rekaman" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex max-w-full min-w-0 flex-col gap-1.5">
            <span className="text-label text-ink-700" aria-hidden="true">
              Verifikasi
            </span>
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
          </div>
          <div className="flex flex-wrap items-end gap-3 max-sm:w-full">
            <div className="w-[200px] max-sm:flex-1">
              <SelectField label="Hasil AI" value={label} onChange={(e) => update({ hasil: e.target.value })}>
                <option value="">Semua hasil</option>
                <option value="normal">Normal</option>
                <option value="abnormal">Tidak normal</option>
                <option value="poor_quality">Rekaman kurang jelas</option>
              </SelectField>
            </div>
            <div className="w-[190px] max-sm:flex-1">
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
          <p className="m-0 flex flex-wrap items-center gap-2 text-[15px]">
            Hanya rekaman milik
            <span className="inline-flex h-9 items-center gap-1 rounded-full border border-border-control bg-primary-50 pr-1 pl-3.5 font-semibold">
              {selectedPatient.data?.full_name ?? "pasien ini"}
              <button
                type="button"
                onClick={() => update({ pasien: "" })}
                aria-label="Hapus filter pasien"
                className="grid size-7 place-items-center rounded-full hover:bg-primary-100"
              >
                <X aria-hidden="true" className="size-4" />
              </button>
            </span>
          </p>
        )}

        {list.isPending ? (
          <Spinner />
        ) : list.isError ? (
          <Alert tone="error">{errorMessage(list.error)}</Alert>
        ) : list.data.items.length === 0 ? (
          <div className="rounded-md border border-dashed border-border-control">
            <EmptyState title={mode === "queue" && verification === "unverified" ? "Semua rekaman sudah ditinjau" : "Tidak ada rekaman"}>
              {mode === "queue" && verification === "unverified" ? "Rekaman baru akan muncul di sini." : "Ubah filter untuk melihat rekaman lain."}
            </EmptyState>
          </div>
        ) : (
          <>
            {/* Phones: one row per recording */}
            <ul className="m-0 list-none divide-y divide-border-subtle rounded-md border border-border-subtle bg-surface-card p-0 md:hidden">
              {list.data.items.map((d) => {
                const p = names.data?.get(d.patient_id);
                return (
                  <li key={d.id}>
                    <Link to={`${base}/rekaman/${d.id}`} className="flex flex-col gap-2 px-4 py-3.5 text-ink-900 no-underline hover:bg-surface-page hover:text-ink-900">
                      <span className="flex items-start justify-between gap-2">
                        <span className="min-w-0">
                          <span className="block truncate font-bold">{p?.full_name ?? (names.isPending ? "Memuat…" : "Pasien")}</span>
                          <span className="tabular text-[13px] text-ink-500">
                            {formatDateTime(d.created_at)}, {formatDuration(d.audio.duration_sec)}
                          </span>
                        </span>
                        <ChevronRight aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary-600" strokeWidth={1.75} />
                      </span>
                      <span className="flex flex-wrap items-center gap-2">
                        <DetectionBadge detection={d} />
                        {d.prediction && <span className="tabular text-sm font-semibold text-ink-700">{confidence(d)}</span>}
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
                  <tr>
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
                    <th scope="col" className={`${TH} text-right`}>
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
                        className={`border-b border-border-subtle last:border-b-0 hover:bg-surface-page ${
                          abnormal ? "shadow-[inset_3px_0_0_var(--color-abnormal-bar)]" : ""
                        }`}
                      >
                        <td className="px-4 py-3">
                          <span className="block font-bold whitespace-nowrap">{p?.full_name ?? (names.isPending ? "Memuat…" : "Pasien")}</span>
                          {p && patientSummary(p) && <span className="text-[13px] text-ink-500">{patientSummary(p)}</span>}
                        </td>
                        <td className="tabular px-4 py-3 whitespace-nowrap">{formatDateTime(d.created_at)}</td>
                        <td className="tabular px-4 py-3 whitespace-nowrap">{formatDuration(d.audio.duration_sec)}</td>
                        <td className="px-4 py-3">
                          <span className="flex items-center gap-2">
                            <DetectionBadge detection={d} />
                            {d.prediction && <span className="tabular font-semibold text-ink-700">{confidence(d)}</span>}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <VerificationBadge verified={d.verification.status === "verified"} short />
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Link to={`${base}/rekaman/${d.id}`} className="whitespace-nowrap">
                            {user.role === "admin" ? "Lihat" : "Tinjau"}
                            <span className="sr-only">
                              {" "}
                              rekaman {p?.full_name ?? ""} {formatDateTime(d.created_at)}
                            </span>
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
      </section>
    </>
  );
}
