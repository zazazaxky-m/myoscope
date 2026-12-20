import { ArrowLeft, Headphones, LoaderCircle, MessageSquareText, Trash2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { DetectionBadge, ResultBadge, VerificationBadge } from "../../components/ui/Badge";
import { AudioPlayer } from "../../components/ui/AudioPlayer";
import { Button } from "../../components/ui/Button";
import { Dialog } from "../../components/ui/Dialog";
import { Alert, Disclaimer, EmptyState, Spinner } from "../../components/ui/Feedback";
import { Card, Meta, SectionHeader } from "../../components/ui/Layout";
import { ProbabilityBars } from "../../components/ui/ProbabilityBars";
import { useToast } from "../../components/ui/Toast";
import { ApiError } from "../../lib/api";
import { errorMessage } from "../../lib/errors";
import { formatDate, formatDateTime, formatDuration } from "../../lib/format";
import { labelMeta, SITE_TEXT, type Tone } from "../../lib/labels";
import { useDeleteDetection, useDetection } from "../../lib/queries";
import type { Detection } from "../../lib/types";

// Flat tinted panel per result; the label is always icon + text inside it.
const PANEL: Record<Tone, string> = {
  normal: "bg-normal-bg border-normal-border",
  abnormal: "bg-abnormal-bg border-abnormal-border",
  poor: "bg-poor-bg border-poor-border",
  pending: "bg-surface-card border-border-control border-dashed",
  other: "bg-surface-sunken border-border-subtle",
};

function PanelShell({ tone, children, busy }: { tone: Tone; children: ReactNode; busy?: boolean }) {
  return (
    <section aria-labelledby="ringkasan-hasil" aria-busy={busy || undefined} className={`flex flex-col gap-3 rounded-lg border px-7 py-6 max-sm:p-4 ${PANEL[tone]}`}>
      {children}
    </section>
  );
}

function clock(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, "0")}.${String(d.getMinutes()).padStart(2, "0")}`;
}

export function ResultPanel({ d }: { d: Detection }) {
  if (d.prediction) {
    const meta = labelMeta(d.prediction.label);
    const doctorLabel = d.verification.status === "verified" ? d.verification.doctor_label : null;
    return (
      <PanelShell tone={meta.tone}>
        <div className="flex flex-wrap items-center gap-2">
          <ResultBadge label={d.prediction.label} large />
          <VerificationBadge verified={d.verification.status === "verified"} />
        </div>
        <h2 id="ringkasan-hasil" className="m-0 mt-1 max-w-[720px] text-[28px] leading-9 font-bold tracking-[-0.015em] max-sm:text-[22px] max-sm:leading-7">
          {meta.headline}
        </h2>
        <p className="m-0 max-w-[680px] text-ink-700">
          {meta.advice}
          {d.doctor_note && meta.tone !== "poor" ? " Baca juga catatan dokter di bawah." : ""}
        </p>
        {doctorLabel && doctorLabel !== d.prediction.label && (
          <p className="m-0 flex flex-wrap items-center gap-2 text-[15px] font-semibold text-ink-900">
            Penilaian dokter: <ResultBadge label={doctorLabel} />
          </p>
        )}
      </PanelShell>
    );
  }
  if (d.status === "failed") {
    return (
      <PanelShell tone="poor">
        <DetectionBadge detection={d} large />
        <h2 id="ringkasan-hasil" className="m-0 text-h2 max-sm:text-xl">
          Rekaman ini tidak bisa dianalisis.
        </h2>
        <p className="m-0 text-ink-700">Coba rekam ulang di tempat tenang, lalu unggah lagi. Dokter tetap dapat mendengarkan rekaman ini.</p>
      </PanelShell>
    );
  }
  const retrying = (d.prediction_job?.attempts ?? 0) > 0 && d.prediction_job?.status === "queued";
  return (
    <PanelShell tone="pending" busy>
      <DetectionBadge detection={d} large />
      <h2 id="ringkasan-hasil" className="m-0 flex items-center gap-2 text-h2 max-sm:text-xl">
        <LoaderCircle aria-hidden="true" className="size-6 animate-spin text-primary-600" strokeWidth={1.75} />
        AI sedang menganalisis rekaman Anda.
      </h2>
      <p className="m-0 text-ink-700">
        {retrying
          ? "Layanan AI sedang sibuk. Kami akan mencoba lagi otomatis; Anda boleh menutup halaman ini."
          : "Biasanya hanya beberapa detik. Halaman ini diperbarui otomatis."}
      </p>
    </PanelShell>
  );
}

export function PatientResult() {
  const { id = "" } = useParams();
  const detection = useDetection(id);
  const remove = useDeleteDetection();
  const navigate = useNavigate();
  const toast = useToast();
  const [confirm, setConfirm] = useState(false);

  if (detection.isPending) return <Spinner />;
  if (detection.isError) {
    const notFound = detection.error instanceof ApiError && (detection.error.status === 404 || detection.error.status === 403);
    return notFound ? (
      <EmptyState title="Rekaman tidak ditemukan">
        <p className="m-0 mb-4">Rekaman ini tidak ada atau sudah dihapus.</p>
        <Link to="/pasien/riwayat">Kembali ke riwayat</Link>
      </EmptyState>
    ) : (
      <Alert tone="error">{errorMessage(detection.error)}</Alert>
    );
  }
  const d = detection.data;

  const doDelete = async () => {
    await remove.mutateAsync(d.id);
    setConfirm(false);
    toast("Rekaman dihapus.");
    navigate("/pasien/riwayat", { replace: true });
  };

  return (
    <>
      <Link to="/pasien/riwayat" className="-mb-4 inline-flex items-center gap-1.5 self-start text-[15px] no-underline max-sm:-mb-2">
        <ArrowLeft aria-hidden="true" className="size-[18px]" strokeWidth={1.75} />
        Riwayat
      </Link>
      <div className="flex flex-col gap-1.5">
        <h1 className="m-0 text-h1 tracking-[-0.02em] max-sm:text-[26px] max-sm:leading-[34px]">Hasil pemeriksaan</h1>
        <p className="m-0 text-ink-700">
          Direkam {formatDate(d.created_at)} pukul {clock(d.created_at)}, {formatDuration(d.audio.duration_sec)}.
        </p>
      </div>

      <div className="flex flex-col gap-3">
        <ResultPanel d={d} />
        <Disclaimer />
      </div>

      {d.doctor_note && (
        <section aria-labelledby="catatan" className="flex gap-4 rounded-r-md border-l-4 border-primary-600 bg-surface-card py-5 pr-6 pl-5 max-sm:pr-4">
          <MessageSquareText aria-hidden="true" className="mt-1 size-5 shrink-0 text-primary-600" strokeWidth={1.75} />
          <div className="flex min-w-0 flex-col gap-1.5">
            <h2 id="catatan" className="m-0 text-h3">
              Catatan dokter
            </h2>
            <p className="m-0 max-w-[680px] text-body-lg whitespace-pre-line text-ink-900">{d.doctor_note.text}</p>
            <p className="m-0 text-sm text-ink-500">Ditulis {formatDateTime(d.doctor_note.updated_at)}</p>
          </div>
        </section>
      )}

      <section aria-labelledby="rekaman" className="flex flex-col gap-3">
        <SectionHeader id="rekaman" title="Rekaman">
          <span className="flex items-center gap-1.5 text-sm text-ink-500">
            <Headphones aria-hidden="true" className="size-4" strokeWidth={1.75} />
            Lebih jelas dengan headphone
          </span>
        </SectionHeader>
        <Card padding="p-5 max-sm:p-3">
          <AudioPlayer url={d.audio_url} sourceKey={d.id} durationHint={d.audio.duration_sec} onRefreshUrl={() => detection.refetch()} />
        </Card>
      </section>

      <div className="grid items-start gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,3fr)_minmax(260px,2fr)]">
        {d.prediction ? (
          <section aria-labelledby="keyakinan" className="flex flex-col gap-4">
            <SectionHeader id="keyakinan" title="Keyakinan AI per kategori" />
            <ProbabilityBars probabilities={d.prediction.probabilities} />
            <p className="m-0 text-sm text-ink-500">Angka ini menunjukkan seberapa yakin AI pada tiap kategori, bukan tingkat keparahan.</p>
          </section>
        ) : (
          <div />
        )}
        <aside aria-label="Rincian rekaman" className="flex flex-col gap-5 lg:border-l lg:border-border-subtle lg:pl-8">
          <dl className="m-0 grid grid-cols-2 gap-x-6 gap-y-4">
            <Meta label="Durasi">{formatDuration(d.audio.duration_sec)}</Meta>
            <Meta label="Titik perekaman">{d.auscultation_site ? (SITE_TEXT[d.auscultation_site] ?? d.auscultation_site) : "Tidak diisi"}</Meta>
            <Meta label="Diunggah oleh">{d.uploaded_by_role === "doctor" ? "Dokter" : "Anda"}</Meta>
            {d.prediction && <Meta label="Versi model AI">{d.prediction.model_version}</Meta>}
            {d.verification.verified_at && <Meta label="Ditinjau dokter">{formatDateTime(d.verification.verified_at)}</Meta>}
          </dl>
          <div>
            <Button variant="danger-ghost" icon={Trash2} onClick={() => setConfirm(true)} className="-ml-3">
              Hapus rekaman
            </Button>
          </div>
        </aside>
      </div>

      <Dialog
        open={confirm}
        title="Hapus rekaman ini?"
        onClose={() => setConfirm(false)}
        actions={
          <>
            <Button variant="secondary" onClick={() => setConfirm(false)}>
              Batal
            </Button>
            <Button variant="danger" icon={Trash2} loading={remove.isPending} loadingText="Menghapus…" onClick={() => void doDelete().catch(() => {})}>
              Hapus
            </Button>
          </>
        }
      >
        <p className="m-0">
          Rekaman, hasil AI, dan catatan dokter untuk rekaman {formatDateTime(d.created_at)} tidak akan tampil lagi bagi Anda maupun dokter.
        </p>
        {remove.isError && (
          <div className="mt-3">
            <Alert tone="error">{errorMessage(remove.error)}</Alert>
          </div>
        )}
      </Dialog>
    </>
  );
}
