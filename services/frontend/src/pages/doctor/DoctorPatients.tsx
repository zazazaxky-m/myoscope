import { Search, Upload } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { Button } from "../../components/ui/Button";
import { Dialog } from "../../components/ui/Dialog";
import { Alert, EmptyState, Spinner } from "../../components/ui/Feedback";
import { TextField } from "../../components/ui/Field";
import { PageHeader, Pagination } from "../../components/ui/Layout";
import { UploadPanel } from "../../components/UploadPanel";
import { errorMessage } from "../../lib/errors";
import { formatDate, formatDateTime } from "../../lib/format";
import { usePatientSearch } from "../../lib/queries";
import type { User } from "../../lib/types";
import { patientSummary } from "./DetectionList";

const LIMIT = 20;

export function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setV(value), ms);
    return () => window.clearTimeout(t);
  }, [value, ms]);
  return v;
}

export function DoctorPatients() {
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get("cari") ?? "");
  const debounced = useDebounced(q.trim());
  const offset = Number(params.get("dari") ?? 0) || 0;
  const list = usePatientSearch(debounced, LIMIT, offset);
  const [uploadFor, setUploadFor] = useState<User | null>(null);

  useEffect(() => {
    const p = new URLSearchParams(params);
    if (debounced) p.set("cari", debounced);
    else p.delete("cari");
    if ((params.get("cari") ?? "") !== debounced) p.delete("dari");
    setParams(p, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);

  return (
    <>
      <PageHeader title="Pasien" subtitle="Cari pasien untuk melihat rekamannya atau mengunggah rekaman atas nama pasien." />
      <section aria-label="Daftar pasien" className="glass flex flex-col gap-4 rounded-md p-5 max-sm:p-3.5">
        <div className="relative max-w-[420px]">
          <TextField label="Cari pasien" type="search" placeholder="Nama atau email" value={q} onChange={(e) => setQ(e.target.value)} className="pl-10" />
          <Search aria-hidden="true" className="pointer-events-none absolute bottom-3 left-3 size-5 text-ink-500" strokeWidth={1.75} />
        </div>
        {list.isPending ? (
          <Spinner />
        ) : list.isError ? (
          <Alert tone="error">{errorMessage(list.error)}</Alert>
        ) : list.data.items.length === 0 ? (
          <EmptyState title={debounced ? "Pasien tidak ditemukan" : "Belum ada pasien"} />
        ) : (
          <>
            <div className="relative overflow-x-auto rounded-md border border-glass-border bg-white/55">
              <table className="w-full min-w-[680px] border-collapse text-sm">
                <caption className="sr-only">Pasien</caption>
                <thead>
                  <tr className="bg-surface-page/70 text-left text-ink-700">
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Nama
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Tanggal lahir
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Terdaftar
                    </th>
                    <th scope="col" className="px-4 py-3 text-right font-semibold">
                      <span className="sr-only">Aksi</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {list.data.items.map((p) => (
                    <tr key={p.id} className="border-t border-border-subtle hover:bg-primary-50/70 transition-colors">
                      <td className="px-4 py-3">
                        <span className="block font-bold">{p.full_name}</span>
                        <span className="text-[13px] text-ink-500">
                          <span className="font-mono">{p.id.slice(0, 8)}</span>
                          {patientSummary(p) ? ` · ${patientSummary(p)}` : ""}
                        </span>
                      </td>
                      <td className="tabular px-4 py-3">{formatDate(p.patient?.date_of_birth)}</td>
                      <td className="tabular px-4 py-3">{formatDateTime(p.created_at)}</td>
                      <td className="px-4 py-3">
                        <span className="flex items-center justify-end gap-3">
                          <Link to={`/dokter/rekaman?pasien=${p.id}`} className="whitespace-nowrap">
                            Lihat rekaman<span className="sr-only"> {p.full_name}</span>
                          </Link>
                          <Button variant="secondary" size="sm" icon={Upload} onClick={() => setUploadFor(p)}>
                            Unggah<span className="sr-only"> rekaman untuk {p.full_name}</span>
                          </Button>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              total={list.data.total}
              limit={LIMIT}
              offset={offset}
              onChange={(o) => {
                const p = new URLSearchParams(params);
                if (o) p.set("dari", String(o));
                else p.delete("dari");
                setParams(p, { replace: true });
              }}
            />
          </>
        )}
      </section>
      <Dialog open={uploadFor !== null} title={`Unggah rekaman untuk ${uploadFor?.full_name ?? ""}`} onClose={() => setUploadFor(null)} wide>
        {uploadFor && <UploadPanel patientId={uploadFor.id} resultPath={(id) => `/dokter/rekaman/${id}`} />}
      </Dialog>
    </>
  );
}
