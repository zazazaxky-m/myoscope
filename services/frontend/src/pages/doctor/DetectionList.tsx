import { ChevronRight, CircleDashed, Clock, ShieldCheck, TriangleAlert, X } from "lucide-react";
import { Link, useSearchParams } from "react-router";
import { DetectionBadge, VerificationBadge } from "../../components/ui/Badge";
import { Alert, EmptyState, Spinner } from "../../components/ui/Feedback";
import { SelectField } from "../../components/ui/Field";
import { PageHeader, Pagination, StatCard } from "../../components/ui/Layout";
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

function Segmented({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const options = [
    { v: "unverified", text: "Belum ditinjau" },
    { v: "verified", text: "Sudah ditinjau" },
    { v: "", text: "Semua" },
  ];
  return (
    <div role="group" aria-label="Status verifikasi" className="inline-flex rounded-sm border border-border-control bg-white/80 p-0.5 max-sm:grid max-sm:w-full max-sm:grid-cols-3">
      {options.map((o) => (
        <button
          key={o.v}
          type="button"
          aria-pressed={value === o.v}
          onClick={() => onChange(o.v)}
          className={`h-9 rounded-[4px] px-3.5 text-sm font-semibold whitespace-nowrap transition-colors max-sm:px-1.5 max-sm:text-[13px] ${
            value === o.v ? "bg-primary-600 text-white" : "text-ink-700 hover:bg-primary-50"
          }`}
        >
          {o.text}
        </button>
      ))}
    </div>
  );
}

function confidence(d: Detection): string {
  if (!d.prediction) return "—";
  const p = d.prediction.probabilities[d.prediction.label];
  return p === undefined ? "—" : formatPercent(p);
}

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
      ? "Rekaman yang belum ditinjau dokter, terbaru di atas. Hasil tidak normal ditandai oranye."
      : user.role === "admin"
        ? "Semua rekaman pasien (hanya baca)."
        : "Semua rekaman pasien, terbaru di atas.";

  return (
    <>
      <PageHeader title={title} subtitle={subtitle} />

      {stats.data && (
        <section aria-label="Ringkasan" className="grid grid-cols-2 gap-4 max-sm:gap-3 xl:grid-cols-4">
          <StatCard label="Belum ditinjau" value={stats.data.unverified} icon={<CircleDashed aria-hidden="true" className="size-4" strokeWidth={1.75} />} />
          <StatCard
            label="Tidak normal, belum ditinjau"
            value={abnormalOpen.data?.total ?? "—"}
            tone="text-abnormal-fg"
            icon={<TriangleAlert aria-hidden="true" className="size-4" strokeWidth={1.75} />}
          />
          <StatCard label="Sudah ditinjau" value={stats.data.verified} icon={<ShieldCheck aria-hidden="true" className="size-4" strokeWidth={1.75} />} />
          <StatCard label="Sedang dianalisis" value={stats.data.pending} icon={<Clock aria-hidden="true" className="size-4" strokeWidth={1.75} />} />
        </section>
      )}

      <section aria-label="Daftar rekaman" className="glass flex flex-col gap-4 rounded-md p-5 max-sm:p-3.5">
        <div className="flex flex-wrap items-end gap-4">
          <div className="flex flex-col gap-1.5">
            <span className="text-label text-ink-700" aria-hidden="true">
              Verifikasi
            </span>
            <Segmented value={verification} onChange={(v) => update({ verifikasi: v === defaultVerification ? "" : v || "semua" })} />
          </div>
          <div className="w-[220px] max-sm:w-full">
            <SelectField label="Hasil AI" value={label} onChange={(e) => update({ hasil: e.target.value })}>
              <option value="">Semua hasil</option>
              <option value="normal">Normal</option>
              <option value="abnormal">Tidak normal</option>
              <option value="poor_quality">Rekaman kurang jelas</option>
            </SelectField>
          </div>
          <div className="w-[200px] max-sm:w-full">
            <SelectField label="Status analisis" value={status} onChange={(e) => update({ status: e.target.value })}>
              <option value="">Semua status</option>
              <option value="completed">Selesai</option>
              <option value="pending">Sedang dianalisis</option>
              <option value="failed">Tidak bisa dianalisis</option>
            </SelectField>
          </div>
          {patientId && (
            <div className="flex flex-col gap-1.5">
              <span className="text-label text-ink-700">Pasien</span>
              <span className="inline-flex h-11 items-center gap-2 rounded-full border border-border-control bg-primary-50 pr-1.5 pl-3.5 text-[15px] font-semibold">
                {selectedPatient.data?.full_name ?? "Memuat…"}
                <button
                  type="button"
                  onClick={() => update({ pasien: "" })}
                  aria-label="Hapus filter pasien"
                  className="grid size-8 place-items-center rounded-full hover:bg-primary-100"
                >
                  <X aria-hidden="true" className="size-4" />
                </button>
              </span>
            </div>
          )}
        </div>

        {list.isPending ? (
          <Spinner />
        ) : list.isError ? (
          <Alert tone="error">{errorMessage(list.error)}</Alert>
        ) : list.data.items.length === 0 ? (
          <EmptyState title={mode === "queue" && verification === "unverified" ? "Semua rekaman sudah ditinjau" : "Tidak ada rekaman"}>
            {mode === "queue" && verification === "unverified" ? "Rekaman baru akan muncul di sini." : "Ubah filter untuk melihat rekaman lain."}
          </EmptyState>
        ) : (
          <>
            {/* Phones: one card per recording */}
            <ul className="m-0 flex list-none flex-col gap-2 p-0 md:hidden">
              {list.data.items.map((d) => {
                const p = names.data?.get(d.patient_id);
                return (
                  <li key={d.id}>
                    <Link
                      to={`${base}/rekaman/${d.id}`}
                      className="flex flex-col gap-2 rounded-md border border-glass-border bg-white/70 p-3.5 text-ink-900 no-underline hover:bg-white hover:text-ink-900"
                    >
                      <span className="flex items-start justify-between gap-2">
                        <span className="min-w-0">
                          <span className="block truncate font-bold">{p?.full_name ?? (names.isPending ? "Memuat…" : "Pasien")}</span>
                          <span className="tabular text-[13px] text-ink-500">
                            {formatDateTime(d.created_at)} · {formatDuration(d.audio.duration_sec)}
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
            <div className="relative overflow-x-auto rounded-md border border-glass-border bg-white/55 max-md:hidden">
              <table className="w-full min-w-[720px] border-collapse text-sm">
                <caption className="sr-only">{title}</caption>
                <thead>
                  <tr className="bg-surface-page/70 text-left text-ink-700">
                    <th scope="col" className="border-b border-border-subtle px-4 py-3 font-semibold whitespace-nowrap">
                      Pasien
                    </th>
                    <th scope="col" className="border-b border-border-subtle px-4 py-3 font-semibold whitespace-nowrap">
                      Diunggah
                    </th>
                    <th scope="col" className="border-b border-border-subtle px-4 py-3 font-semibold whitespace-nowrap">
                      Durasi
                    </th>
                    <th scope="col" className="border-b border-border-subtle px-4 py-3 font-semibold whitespace-nowrap">
                      Hasil AI
                    </th>
                    <th scope="col" className="border-b border-border-subtle px-4 py-3 font-semibold whitespace-nowrap">
                      Verifikasi
                    </th>
                    <th scope="col" className="border-b border-border-subtle px-4 py-3 text-right font-semibold whitespace-nowrap">
                      <span className="sr-only">Aksi</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {list.data.items.map((d) => {
                    const p = names.data?.get(d.patient_id);
                    return (
                      <tr key={d.id} className="border-b border-border-subtle last:border-b-0 hover:bg-primary-50/70 transition-colors">
                        <td className="px-4 py-3">
                          <span className="block font-bold">{p?.full_name ?? (names.isPending ? "Memuat…" : "Pasien")}</span>
                          <span className="text-[13px] text-ink-500">
                            <span className="font-mono">{d.patient_id.slice(0, 8)}</span>
                            {p && patientSummary(p) ? ` · ${patientSummary(p)}` : ""}
                          </span>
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
