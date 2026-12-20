import { CircleCheck, CircleX, ExternalLink, LoaderCircle, Power } from "lucide-react";
import { ResultBadge } from "../../components/ui/Badge";
import { Alert, Spinner } from "../../components/ui/Feedback";
import { Card, PageHeader } from "../../components/ui/Layout";
import { errorMessage } from "../../lib/errors";
import { useModels } from "../../lib/queries";
import type { ModelInfo } from "../../lib/types";

const STATE: Record<ModelInfo["state"], { text: string; icon: typeof CircleCheck; cls: string }> = {
  ready: { text: "Siap", icon: CircleCheck, cls: "text-primary-700" },
  loading: { text: "Memuat", icon: LoaderCircle, cls: "text-ink-700" },
  failed: { text: "Gagal dimuat", icon: CircleX, cls: "text-danger-600" },
  inactive: { text: "Tidak aktif", icon: Power, cls: "text-ink-500" },
};

export function ModelsPage() {
  const models = useModels();
  return (
    <>
      <PageHeader title="Model AI" subtitle="Model yang terpasang di layanan AI. Model aktif dipilih lewat konfigurasi server (ACTIVE_MODEL)." />
      <Alert>
        Model ini mengelompokkan bunyi jantung (normal, tidak normal, rekaman kurang jelas). Model ini <strong>tidak</strong> mendeteksi serangan
        jantung (MI). Hasil AI adalah alat bantu, bukan diagnosis medis.
      </Alert>
      {models.isPending ? (
        <Spinner />
      ) : models.isError ? (
        <Alert tone="error">{errorMessage(models.error)}</Alert>
      ) : (
        <>
          <p className="m-0 text-[15px] text-ink-700">
            Tujuan penggunaan: <strong>{models.data.deployment_purpose === "research" ? "riset" : "komersial"}</strong>
          </p>
          <div className="grid gap-4 lg:grid-cols-2">
            {models.data.models.map((m) => {
              const st = STATE[m.state] ?? STATE.inactive;
              return (
                <Card key={m.name} as="article" className="flex flex-col gap-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="m-0 font-mono text-lg leading-7 break-all">{m.name}</h2>
                      <p className="m-0 text-sm text-ink-500">versi {m.version}</p>
                    </div>
                    <span className="flex flex-wrap gap-2">
                      {m.active && (
                        <span className="inline-flex h-7 items-center rounded-full bg-primary-600 px-3 text-sm font-semibold text-white">Aktif</span>
                      )}
                      <span className={`inline-flex h-7 items-center gap-1.5 rounded-full border border-border-control px-3 text-sm font-semibold ${st.cls}`}>
                        <st.icon aria-hidden="true" className={`size-4 ${m.state === "loading" ? "animate-spin" : ""}`} strokeWidth={1.75} />
                        {st.text}
                      </span>
                    </span>
                  </div>
                  {m.description && <p className="m-0 text-[15px] text-ink-700">{m.description}</p>}
                  <div className="flex flex-wrap gap-2">
                    {m.labels.map((l) => (
                      <ResultBadge key={l} label={l} />
                    ))}
                  </div>
                  <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[15px]">
                    <dt className="text-ink-500">Lisensi</dt>
                    <dd className="m-0">
                      {m.license} · {m.commercial_use_allowed ? "boleh dipakai komersial" : "hanya non-komersial"}
                    </dd>
                    <dt className="text-ink-500">Sample rate</dt>
                    <dd className="m-0">{m.sample_rate.toLocaleString("id-ID")} Hz</dd>
                    {m.window_sec !== null && (
                      <>
                        <dt className="text-ink-500">Jendela</dt>
                        <dd className="m-0">{m.window_sec.toFixed(2).replace(".", ",")} detik</dd>
                      </>
                    )}
                    {m.source && (
                      <>
                        <dt className="text-ink-500">Sumber</dt>
                        <dd className="m-0 min-w-0">
                          <a href={m.source.url} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 break-all">
                            {m.source.repo_id}
                            <ExternalLink aria-hidden="true" className="size-4 shrink-0" />
                            <span className="sr-only">(membuka tab baru)</span>
                          </a>
                        </dd>
                        <dt className="text-ink-500">Revisi</dt>
                        <dd className="m-0 font-mono text-mono-sm break-all">{m.source.revision}</dd>
                      </>
                    )}
                  </dl>
                </Card>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}
