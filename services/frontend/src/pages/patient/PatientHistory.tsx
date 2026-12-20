import { useSearchParams } from "react-router";
import { PatientDetectionList } from "../../components/PatientDetectionList";
import { LinkButton } from "../../components/ui/Button";
import { Alert, Disclaimer, EmptyState, Spinner } from "../../components/ui/Feedback";
import { SelectField } from "../../components/ui/Field";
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
      <PageHeader title="Riwayat rekaman" subtitle="Semua rekaman Anda, terbaru di atas." actions={<LinkButton to="/pasien">Unggah rekaman</LinkButton>} />
      <Card>
        <div className="mb-2 max-w-[280px]">
          <SelectField label="Hasil AI" value={label} onChange={(e) => update({ hasil: e.target.value, dari: "" })}>
            <option value="">Semua hasil</option>
            <option value="normal">Normal</option>
            <option value="abnormal">Tidak normal</option>
            <option value="poor_quality">Rekaman kurang jelas</option>
          </SelectField>
        </div>
        {list.isPending ? (
          <Spinner />
        ) : list.isError ? (
          <Alert tone="error">{errorMessage(list.error)}</Alert>
        ) : list.data.items.length === 0 ? (
          <EmptyState title={label ? "Tidak ada rekaman dengan hasil ini" : "Belum ada rekaman"} />
        ) : (
          <>
            <PatientDetectionList items={list.data.items} />
            <div className="mt-4">
              <Pagination total={list.data.total} limit={LIMIT} offset={offset} onChange={(o) => update({ dari: o ? String(o) : "" })} />
            </div>
          </>
        )}
      </Card>
      <Disclaimer />
    </>
  );
}
