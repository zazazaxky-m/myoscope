import { ArrowLeft, Headphones, LoaderCircle, MessageSquareText, ShieldCheck, Trash2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { clock } from "../../components/PatientDetectionList";
import { AudioPlayer } from "../../components/ui/AudioPlayer";
import { DetectionBadge, ResultBadge, VerificationBadge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Ring } from "../../components/ui/Charts";
import { Dialog } from "../../components/ui/Dialog";
import { Alert, Disclaimer, EmptyState, Spinner } from "../../components/ui/Feedback";
import { Card, CardHeader, Meta, PageHeader } from "../../components/ui/Layout";
import { ProbabilityBars } from "../../components/ui/ProbabilityBars";
import { useToast } from "../../components/ui/Toast";
import { ApiError } from "../../lib/api";
import { errorMessage } from "../../lib/errors";
import { formatDate, formatDateTime, formatDuration, formatPercent } from "../../lib/format";
import { labelMeta, SITE_TEXT, type Tone } from "../../lib/labels";
import { useDeleteDetection, useDetection } from "../../lib/queries";
import type { Detection } from "../../lib/types";

// Tinted result panel; the label is always icon + text inside it.
const PANEL: Record<Tone, string> = {
  normal: "bg-normal-bg border-normal-border",
  abnormal: "bg-abnormal-bg border-abnormal-border",
  poor: "bg-poor-bg border-poor-border",
  pending: "bg-surface-page border-border-control border-dashed",
  other: "bg-surface-sunken border-border-subtle",
};

function PanelShell({ tone, children, aside, busy }: { tone: Tone; children: ReactNode; aside?: ReactNode; busy?: boolean }) {
  return (
    <section
      aria-labelledby="ringkasan-hasil"
      aria-busy={busy || undefined}
      className={`flex items-center gap-6 rounded-md border p-6 max-sm:flex-col max-sm:items-start max-sm:gap-4 max-sm:p-4 ${PANEL[tone]}`}
    >
      {aside}
      <div className="flex min-w-0 flex-col gap-2.5">{children}</div>
    </section>
  );
}

export function ResultPanel({ d }: { d: Detection }) {
  if (d.prediction) {
    const meta = labelMeta(d.prediction.label);
    const share = d.prediction.probabilities[d.prediction.label] ?? 0;
    const doctorLabel = d.verification.status === "verified" ? d.verification.doctor_label : null;
    return (
      <PanelShell
        tone={meta.tone}
        aside={
          <Ring value={share} tone={meta.tone} size={104}>
            <span className="tabular block text-xl leading-6 font-bold text-ink-900">{formatPercent(share)}</span>
            <span className="block text-[11px] leading-4 font-semibold text-ink-700">keyakinan AI</span>
          </Ring>
        }
      >
        <div className="flex flex-wrap items-center gap-2">
          <ResultBadge label={d.prediction.label} large />
          <VerificationBadge verified={d.verification.status === "verified"} />
        </div>
        <h2 id="ringkasan-hasil" className="m-0 max-w-[620px] text-[22px] leading-8 font-bold tracking-[-0.01em] max-sm:text-xl max-sm:leading-7">
          {meta.headline}
        </h2>
        <p className="m-0 max-w-[620px] text-[15px] text-ink-700">
          {meta.advice}
          {d.doctor_note && meta.tone !== "poor" ? " Baca juga catatan dokter." : ""}
        </p>
        {doctorLabel && doctorLabel !== d.prediction.label && (
          <p className="m-0 flex flex-wrap items-center gap-2 text-sm font-semibold text-ink-900">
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
        <h2 id="ringkasan-hasil" className="m-0 text-[22px] leading-8 font-bold max-sm:text-xl">
          Rekaman ini tidak bisa dianalisis.
        </h2>
        <p className="m-0 text-[15px] text-ink-700">Coba rekam ulang di tempat tenang, lalu unggah lagi. Dokter tetap dapat mendengarkan rekaman ini.</p>
      </PanelShell>
    );
  }
  const retrying = (d.prediction_job?.attempts ?? 0) > 0 && d.prediction_job?.status === "queued";
  return (
    <PanelShell tone="pending" busy>
      <DetectionBadge detection={d} large />
      <h2 id="ringkasan-hasil" className="m-0 flex items-center gap-2 text-[22px] leading-8 font-bold max-sm:text-xl">
        <LoaderCircle aria-hidden="true" className="size-6 animate-spin text-primary-600" strokeWidth={1.75} />
        AI sedang menganalisis rekaman Anda.
      </h2>
      <p className="m-0 text-[15px] text-ink-700">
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
      <Link to="/pasien/riwayat" className="-mb-2 inline-flex items-center gap-1.5 self-start text-sm no-underline">
        <ArrowLeft aria-hidden="true" className="size-4" strokeWidth={2} />
        Riwayat
      </Link>
      <PageHeader
        title="Hasil pemeriksaan"
        subtitle={`Direkam ${formatDate(d.created_at)} pukul ${clock(d.created_at)}, ${formatDuration(d.audio.duration_sec)}.`}
        actions={
          <Button variant="secondary" icon={Trash2} onClick={() => setConfirm(true)}>
            Hapus rekaman
          </Button>
        }
      />

      <div className="flex flex-col gap-3">
        <ResultPanel d={d} />
        <Disclaimer />
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-5">
          <Card className="flex flex-col gap-4">
            <CardHeader
              id="rekaman"
              title="Rekaman"
              description="Tekan putar, atau geser di grafik untuk melompat."
              action={
                <span className="flex items-center gap-1.5 text-[13px] text-ink-500">
                  <Headphones aria-hidden="true" className="size-4" strokeWidth={1.75} />
                  Lebih jelas dengan headphone
                </span>
              }
            />
            <AudioPlayer url={d.audio_url} sourceKey={d.id} durationHint={d.audio.duration_sec} onRefreshUrl={() => detection.refetch()} />
          </Card>
          {d.prediction && (
            <Card className="flex flex-col gap-4">
              <CardHeader id="keyakinan" title="Keyakinan AI per kategori" description="Seberapa yakin AI pada tiap kategori, bukan tingkat keparahan." />
              <ProbabilityBars probabilities={d.prediction.probabilities} />
            </Card>
          )}
        </div>

        <div className="flex flex-col gap-5">
          {d.doctor_note ? (
            <Card className="flex flex-col gap-3">
              <CardHeader id="catatan" title="Catatan dokter" description={`Ditulis ${formatDateTime(d.doctor_note.updated_at)}`} />
              <div className="flex gap-3 rounded-sm bg-primary-50 p-4">
                <MessageSquareText aria-hidden="true" className="mt-0.5 size-[18px] shrink-0 text-primary-600" strokeWidth={1.75} />
                <p className="m-0 text-[15px] leading-6 whitespace-pre-line text-ink-900">{d.doctor_note.text}</p>
              </div>
            </Card>
          ) : (
            d.status === "completed" && (
              <Card className="flex items-start gap-3">
                <ShieldCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-ink-500" strokeWidth={1.75} />
                <p className="m-0 text-sm text-ink-700">
                  {d.verification.status === "verified"
                    ? "Dokter sudah meninjau rekaman ini tanpa catatan tambahan."
                    : "Dokter belum meninjau rekaman ini. Catatan dokter akan muncul di sini."}
                </p>
              </Card>
            )
          )}
          <Card className="flex flex-col gap-4">
            <CardHeader title="Rincian" />
            <dl className="m-0 grid grid-cols-2 gap-x-4 gap-y-4">
              <Meta label="Durasi">{formatDuration(d.audio.duration_sec)}</Meta>
              <Meta label="Titik perekaman">{d.auscultation_site ? (SITE_TEXT[d.auscultation_site] ?? d.auscultation_site) : "Tidak diisi"}</Meta>
              <Meta label="Diunggah oleh">{d.uploaded_by_role === "doctor" ? "Dokter" : "Anda"}</Meta>
              {d.prediction && <Meta label="Versi model AI">{d.prediction.model_version}</Meta>}
              {d.verification.verified_at && <Meta label="Ditinjau dokter">{formatDateTime(d.verification.verified_at)}</Meta>}
            </dl>
          </Card>
        </div>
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
