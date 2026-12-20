import { ArrowLeft, Headphones, LoaderCircle, MessageSquareText, Trash2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { DetectionBadge, ResultBadge, VerificationBadge } from "../../components/ui/Badge";
import { AudioPlayer } from "../../components/ui/AudioPlayer";
import { Button } from "../../components/ui/Button";
import { Dialog } from "../../components/ui/Dialog";
import { Alert, Disclaimer, EmptyState, Spinner } from "../../components/ui/Feedback";
import { Card, HeartTrace } from "../../components/ui/Layout";
import { ProbabilityBars } from "../../components/ui/ProbabilityBars";
import { useToast } from "../../components/ui/Toast";
import { ApiError } from "../../lib/api";
import { errorMessage } from "../../lib/errors";
import { formatDateTime, formatDuration } from "../../lib/format";
import { labelMeta, SITE_TEXT, type Tone } from "../../lib/labels";
import { useDeleteDetection, useDetection } from "../../lib/queries";
import type { Detection } from "../../lib/types";

// Tinted panel: tone colour fading into white, with the heartbeat trace as a quiet watermark.
const PANEL: Record<Tone, string> = {
  normal: "bg-linear-to-br from-normal-bg via-normal-bg/70 to-white/80 border-normal-border",
  abnormal: "bg-linear-to-br from-abnormal-bg via-abnormal-bg/70 to-white/80 border-abnormal-border",
  poor: "bg-linear-to-br from-poor-bg via-poor-bg/70 to-white/80 border-poor-border",
  pending: "glass border-dashed border-border-control!",
  other: "bg-linear-to-br from-surface-sunken to-white/80 border-border-subtle",
};
const TRACE: Record<Tone, string> = {
  normal: "text-normal-bar/15",
  abnormal: "text-abnormal-bar/15",
  poor: "text-poor-bar/20",
  pending: "text-aqua-300/60",
  other: "text-ink-500/15",
};

function PanelShell({ tone, children, busy }: { tone: Tone; children: ReactNode; busy?: boolean }) {
  return (
    <section
      aria-labelledby="ringkasan-hasil"
      aria-busy={busy || undefined}
      className={`relative isolate flex flex-col gap-3 overflow-hidden rounded-lg border p-6 shadow-glass max-sm:p-4 md:pr-[36%] ${PANEL[tone]}`}
    >
      <HeartTrace animated={busy} className={`pointer-events-none absolute top-1/2 right-0 -z-10 h-24 w-[34%] -translate-y-1/2 max-md:hidden ${TRACE[tone]}`} />
      {children}
    </section>
  );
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
        <h2 id="ringkasan-hasil" className="m-0 text-h2 max-sm:text-xl">
          {meta.headline}
        </h2>
        <p className="m-0 text-ink-700">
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
      <Link to="/pasien/riwayat" className="inline-flex items-center gap-1.5 self-start text-[15px] no-underline">
        <ArrowLeft aria-hidden="true" className="size-[18px]" strokeWidth={1.75} />
        Kembali ke riwayat
      </Link>
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-h1 max-sm:text-[26px] max-sm:leading-[34px]">Hasil pemeriksaan</h1>
        <p className="m-0 text-ink-700">
          Rekaman {formatDateTime(d.created_at)} · {formatDuration(d.audio.duration_sec)}
        </p>
      </div>

      <div className="flex flex-col gap-3">
        <ResultPanel d={d} />
        <Disclaimer />
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)] max-sm:gap-4">
        <div className="flex min-w-0 flex-col gap-6 max-sm:gap-4">
          {d.doctor_note && (
            <Card className="flex flex-col gap-2">
              <h3 className="m-0 flex items-center gap-2 text-h3">
                <MessageSquareText aria-hidden="true" className="size-5 text-primary-600" strokeWidth={1.75} />
                Catatan dokter
              </h3>
              <p className="m-0 text-sm text-ink-500">{formatDateTime(d.doctor_note.updated_at)}</p>
              <p className="m-0 whitespace-pre-line">{d.doctor_note.text}</p>
            </Card>
          )}
          <Card className="flex flex-col gap-3">
            <h3 className="m-0 text-h3">Rekaman</h3>
            <AudioPlayer url={d.audio_url} sourceKey={d.id} durationHint={d.audio.duration_sec} onRefreshUrl={() => detection.refetch()} />
            <p className="m-0 flex items-center gap-2 text-sm text-ink-500">
              <Headphones aria-hidden="true" className="size-4" strokeWidth={1.75} />
              Gunakan headphone untuk mendengar lebih jelas.
            </p>
          </Card>
          {d.prediction && (
            <Card className="flex flex-col gap-4">
              <h3 className="m-0 text-h3">Keyakinan AI per kategori</h3>
              <ProbabilityBars probabilities={d.prediction.probabilities} />
              <p className="m-0 text-sm text-ink-500">Angka ini adalah keyakinan AI terhadap tiap kategori, bukan tingkat keparahan.</p>
            </Card>
          )}
        </div>
        <Card as="aside" className="flex flex-col gap-4">
          <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-[15px]">
            <dt className="text-ink-500">Direkam</dt>
            <dd className="m-0">{formatDateTime(d.created_at)}</dd>
            <dt className="text-ink-500">Durasi</dt>
            <dd className="m-0">{formatDuration(d.audio.duration_sec)}</dd>
            {d.auscultation_site && (
              <>
                <dt className="text-ink-500">Titik</dt>
                <dd className="m-0">{SITE_TEXT[d.auscultation_site] ?? d.auscultation_site}</dd>
              </>
            )}
            <dt className="text-ink-500">Diunggah oleh</dt>
            <dd className="m-0">{d.uploaded_by_role === "doctor" ? "Dokter" : "Anda"}</dd>
            {d.prediction && (
              <>
                <dt className="text-ink-500">Dianalisis oleh</dt>
                <dd className="m-0">AI Myoscope</dd>
                <dt className="text-ink-500">Versi model</dt>
                <dd className="m-0 break-all">{d.prediction.model_version}</dd>
              </>
            )}
            {d.verification.verified_at && (
              <>
                <dt className="text-ink-500">Ditinjau</dt>
                <dd className="m-0">{formatDateTime(d.verification.verified_at)}</dd>
              </>
            )}
          </dl>
          <div className="border-t border-border-subtle pt-4">
            <Button variant="danger-ghost" icon={Trash2} onClick={() => setConfirm(true)}>
              Hapus rekaman
            </Button>
          </div>
        </Card>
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
