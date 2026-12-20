import { Upload } from "lucide-react";
import { useSearchParams } from "react-router";
import { PatientDetectionList } from "../../components/PatientDetectionList";
import { LinkButton } from "../../components/ui/Button";
import { Alert, Disclaimer, EmptyState, Spinner } from "../../components/ui/Feedback";
import { FilterChips } from "../../components/ui/FilterChips";
import { Card, PageHeader, Pagination } from "../../components/ui/Layout";
import { errorMessage } from "../../lib/errors";
import { useDetections } from "../../lib/queries";

const LIMIT = 20;

export function PatientHistory() {
  const [params, setParams] = useSearchParams();
  const label = params.get("hasil") ?? "";
  const offset = Number(params.get("dari") ?? 0) || 0;
  const list = useDetections({ label: label || undefined, limit: LIMIT, offset });

  const update = (next: Record<string, string>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) {
      if (v) p.set(k, v);
      else p.delete(k);
    }
    setParams(p, { replace: true });
  };

  return (
    <>
      <PageHeader
        title="Riwayat"
        subtitle="Semua rekaman Anda, yang terbaru di atas."
        actions={
          <LinkButton to="/pasien" icon={Upload} variant="secondary">
            Unggah rekaman
          </LinkButton>
        }
      />
      <Card padding="p-0" className="overflow-hidden" as="section">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 max-sm:px-4">
          <h2 className="sr-only">Daftar rekaman</h2>
          <FilterChips
            label="Hasil AI"
            value={label}
            onChange={(v) => update({ hasil: v, dari: "" })}
            options={[
              { value: "", text: "Semua" },
              { value: "normal", text: "Normal" },
              { value: "abnormal", text: "Tidak normal" },
              { value: "poor_quality", text: "Rekaman kurang jelas" },
            ]}
          />
          {list.data && <span className="tabular text-[13px] text-ink-500">{list.data.total} rekaman</span>}
        </div>
        <div className="border-t border-border-subtle">
          {list.isPending ? (
            <div className="px-5">
              <Spinner />
            </div>
          ) : list.isError ? (
            <div className="p-5">
              <Alert tone="error">{errorMessage(list.error)}</Alert>
            </div>
          ) : list.data.items.length === 0 ? (
            <EmptyState title={label ? "Tidak ada rekaman dengan hasil ini" : "Belum ada rekaman"}>
              {label ? "Pilih filter lain untuk melihat rekaman Anda." : "Unggah rekaman dari halaman Beranda."}
            </EmptyState>
          ) : (
            <>
              <PatientDetectionList items={list.data.items} />
              <Pagination total={list.data.total} limit={LIMIT} offset={offset} onChange={(o) => update({ dari: o ? String(o) : "" })} />
            </>
          )}
        </div>
      </Card>
      <Disclaimer />
    </>
  );
}
