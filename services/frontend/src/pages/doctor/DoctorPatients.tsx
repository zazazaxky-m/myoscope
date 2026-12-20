import { Search, Upload } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { Button } from "../../components/ui/Button";
import { Dialog } from "../../components/ui/Dialog";
import { Alert, EmptyState, Spinner } from "../../components/ui/Feedback";
import { TextField } from "../../components/ui/Field";
import { Avatar, PageHeader, Pagination } from "../../components/ui/Layout";
import { UploadPanel } from "../../components/UploadPanel";
import { errorMessage } from "../../lib/errors";
import { formatDate, formatDateTime, initials } from "../../lib/format";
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
      <section aria-label="Daftar pasien" className="flex flex-col overflow-hidden rounded-md border border-border-subtle bg-surface-card shadow-xs">
        <div className="relative max-w-[420px] p-4 pb-3.5">
          <TextField label="Cari pasien" type="search" placeholder="Nama atau email" value={q} onChange={(e) => setQ(e.target.value)} className="pl-10" />
          <Search aria-hidden="true" className="pointer-events-none absolute bottom-[25px] left-7 size-[18px] text-ink-500 max-sm:bottom-[27px]" strokeWidth={1.75} />
        </div>
        {list.isPending ? (
          <div className="px-4">
            <Spinner />
          </div>
        ) : list.isError ? (
          <div className="px-4 pb-4">
            <Alert tone="error">{errorMessage(list.error)}</Alert>
          </div>
        ) : list.data.items.length === 0 ? (
          <EmptyState title={debounced ? "Pasien tidak ditemukan" : "Belum ada pasien"} />
        ) : (
          <>
            <div className="relative overflow-x-auto border-t border-border-subtle">
              <table className="w-full min-w-[680px] border-collapse text-sm">
                <caption className="sr-only">Pasien</caption>
                <thead>
                  <tr className="bg-surface-page">
                    <th scope="col" className="border-b border-border-subtle px-4 py-2.5 text-left text-[13px] font-semibold whitespace-nowrap text-ink-500">
                      Nama
                    </th>
                    <th scope="col" className="border-b border-border-subtle px-4 py-2.5 text-left text-[13px] font-semibold whitespace-nowrap text-ink-500">
                      Tanggal lahir
                    </th>
                    <th scope="col" className="border-b border-border-subtle px-4 py-2.5 text-left text-[13px] font-semibold whitespace-nowrap text-ink-500">
                      Terdaftar
                    </th>
                    <th scope="col" className="border-b border-border-subtle px-4 py-2.5 text-right text-[13px] font-semibold whitespace-nowrap text-ink-500">
                      <span className="sr-only">Aksi</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {list.data.items.map((p) => (
                    <tr key={p.id} className="border-b border-border-subtle transition-colors last:border-b-0 hover:bg-surface-page">
                      <td className="px-4 py-3">
                        <span className="flex items-center gap-3">
                          <Avatar text={initials(p.full_name)} size="sm" />
                          <span className="flex flex-col">
                            <span className="font-semibold text-ink-900">{p.full_name}</span>
                            {patientSummary(p) && <span className="text-[13px] text-ink-500">{patientSummary(p)}</span>}
                          </span>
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
