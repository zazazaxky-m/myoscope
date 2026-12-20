import { ChevronRight, Eye, RefreshCw, ShieldCheck, Undo2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, useParams } from "react-router";
import { DetectionBadge, ResultBadge, VerificationBadge } from "../../components/ui/Badge";
import { AudioPlayer } from "../../components/ui/AudioPlayer";
import { Button } from "../../components/ui/Button";
import { Dialog } from "../../components/ui/Dialog";
import { Alert, Disclaimer, EmptyState, Spinner } from "../../components/ui/Feedback";
import { TextareaField } from "../../components/ui/Field";
import { Avatar, Card } from "../../components/ui/Layout";
import { ProbabilityBars } from "../../components/ui/ProbabilityBars";
import { useToast } from "../../components/ui/Toast";
import { ApiError } from "../../lib/api";
import { useUser } from "../../lib/auth";
import { errorMessage } from "../../lib/errors";
import { ageFrom, formatDateTime, formatDuration, formatPercent, initials } from "../../lib/format";
import { labelMeta, orderedLabels, SITE_TEXT } from "../../lib/labels";
import { useDetection, useLabels, usePatient, usePredictions, useRepredict, useReview, useVerifications } from "../../lib/queries";
import type { Detection, Prediction, User } from "../../lib/types";

const TRIGGER: Record<string, string> = { upload: "unggahan", retry: "unggahan (dicoba ulang)", repredict: "analisis ulang" };

function PatientCard({ d, patient }: { d: Detection; patient: User | undefined }) {
  const age = ageFrom(patient?.patient?.date_of_birth);
  const sex = patient?.patient?.sex === "male" ? "Laki-laki" : patient?.patient?.sex === "female" ? "Perempuan" : null;
  return (
    <Card className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <Avatar text={initials(patient?.full_name ?? "?")} size="lg" />
        <div className="min-w-0">
          <h2 className="m-0 truncate text-xl leading-7 font-bold">{patient?.full_name ?? "Pasien"}</h2>
          <p className="m-0 text-sm text-ink-500">
            <span className="font-mono">{d.patient_id.slice(0, 8)}</span>
            {sex ? ` · ${sex}` : ""}
            {age !== null ? ` · ${age} tahun` : ""}
          </p>
        </div>
      </div>
      <dl className="m-0 grid grid-cols-[repeat(auto-fit,minmax(140px,1fr))] gap-x-6 gap-y-3 text-[15px]">
        <div>
          <dt className="text-sm text-ink-500">Direkam</dt>
          <dd className="m-0">{formatDateTime(d.created_at)}</dd>
        </div>
        <div>
          <dt className="text-sm text-ink-500">Durasi</dt>
          <dd className="m-0">{formatDuration(d.audio.duration_sec)}</dd>
        </div>
        <div>
          <dt className="text-sm text-ink-500">File</dt>
          <dd className="m-0">
            {d.audio.container.toUpperCase()} · {(d.audio.sample_rate_hz / 1000).toLocaleString("id-ID", { maximumFractionDigits: 1 })} kHz ·{" "}
            {d.audio.channels === 1 ? "mono" : `${d.audio.channels} kanal`}
          </dd>
        </div>
        <div>
          <dt className="text-sm text-ink-500">Titik</dt>
          <dd className="m-0">{d.auscultation_site ? (SITE_TEXT[d.auscultation_site] ?? d.auscultation_site) : "—"}</dd>
        </div>
        <div>
          <dt className="text-sm text-ink-500">Diunggah oleh</dt>
          <dd className="m-0">{d.uploaded_by_role === "doctor" ? "Dokter" : "Pasien"}</dd>
        </div>
      </dl>
    </Card>
  );
}

function WindowTable({ p }: { p: Prediction }) {
  if (!p.windows || p.windows.length === 0) return null;
  const codes = orderedLabels(Object.keys(p.probabilities));
  return (
    <details className="group overflow-hidden rounded-md border border-glass-border bg-white/40">
      <summary className="cursor-pointer px-4 py-3 text-[15px] font-semibold text-primary-700">
        Probabilitas per jendela ({p.windows.length})
      </summary>
      <div className="relative overflow-x-auto border-t border-border-subtle bg-white/55">
        <table className="w-full min-w-[520px] border-collapse text-sm">
          <thead>
            <tr className="bg-surface-page/70 text-left text-ink-700">
              <th scope="col" className="px-4 py-2.5 font-semibold">
                Jendela
              </th>
              <th scope="col" className="px-4 py-2.5 font-semibold">
                Waktu
              </th>
              <th scope="col" className="px-4 py-2.5 font-semibold">
                Hasil
              </th>
              {codes.map((c) => (
                <th key={c} scope="col" className="px-4 py-2.5 text-right font-semibold">
                  {labelMeta(c).text}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {p.windows.map((w) => (
              <tr key={w.index} className="border-t border-border-subtle">
                <td className="tabular px-4 py-2.5">{w.index + 1}</td>
                <td className="tabular px-4 py-2.5 whitespace-nowrap">
                  {w.start_sec.toFixed(2).replace(".", ",")}–{w.end_sec.toFixed(2).replace(".", ",")} s
                </td>
                <td className="px-4 py-2.5">
                  <ResultBadge label={w.label} />
                </td>
                {codes.map((c) => (
                  <td key={c} className="tabular px-4 py-2.5 text-right">
                    {formatPercent(w.probabilities[c] ?? 0, 2)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

function AiResult({ d, readOnly }: { d: Detection; readOnly: boolean }) {
  const repredict = useRepredict(d.id);
  const [confirm, setConfirm] = useState(false);
  const toast = useToast();
  const p = d.prediction;
  const running = d.prediction_job?.status === "queued" || d.prediction_job?.status === "running";

  const run = async () => {
    try {
      await repredict.mutateAsync();
      setConfirm(false);
      toast("Analisis ulang dimulai.");
    } catch {
      // shown in the dialog
    }
  };

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="m-0 text-h3">Hasil AI</h3>
        {!readOnly && (
          <Button variant="secondary" size="sm" icon={RefreshCw} onClick={() => setConfirm(true)} disabled={running || d.status === "pending"}>
            Analisis ulang
          </Button>
        )}
      </div>
      {running && (
        <Alert tone="pending">
          {d.prediction_job?.trigger === "repredict" ? "Analisis ulang sedang berjalan." : "AI sedang menganalisis rekaman."} Halaman ini diperbarui
          otomatis.
        </Alert>
      )}
      {p ? (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <ResultBadge label={p.label} large />
            <span className="tabular text-data-lg">{formatPercent(p.probabilities[p.label] ?? 0, 2)}</span>
          </div>
          <ProbabilityBars probabilities={p.probabilities} decimals={2} />
          <WindowTable p={p} />
          <p className="m-0 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-500">
            <span>
              Model <span className="font-mono text-mono-sm text-ink-700">{p.model_name}</span> · v
              <span className="font-mono text-mono-sm text-ink-700">{p.model_version}</span>
            </span>
            {p.model_revision && (
              <span>
                Revisi <span className="font-mono text-mono-sm text-ink-700">{p.model_revision.slice(0, 7)}</span>
              </span>
            )}
            <span>Inferensi {(p.inference_ms / 1000).toFixed(2).replace(".", ",")} s</span>
          </p>
        </>
      ) : d.status === "failed" ? (
        <Alert tone="error" title="Rekaman tidak bisa dianalisis">
          Kode: <span className="font-mono">{d.failure_code ?? "tidak diketahui"}</span>. Rekaman masih bisa didengarkan.
        </Alert>
      ) : (
        <DetectionBadge detection={d} />
      )}
      <Disclaimer compact />

      <Dialog
        open={confirm}
        title="Analisis ulang rekaman ini?"
        onClose={() => setConfirm(false)}
        actions={
          <>
            <Button variant="secondary" onClick={() => setConfirm(false)}>
              Batal
            </Button>
            <Button icon={RefreshCw} loading={repredict.isPending} loadingText="Memulai…" onClick={() => void run()}>
              Analisis ulang
            </Button>
          </>
        }
      >
        <p className="m-0">
          Model AI yang aktif akan menganalisis rekaman ini lagi. Hasil lama tetap tersimpan di riwayat. Setelah hasil baru keluar, status
          verifikasi kembali menjadi “Belum ditinjau”.
        </p>
        {repredict.isError && (
          <div className="mt-3">
            <Alert tone="error">{errorMessage(repredict.error)}</Alert>
          </div>
        )}
      </Dialog>
    </Card>
  );
}

function PredictionHistory({ d }: { d: Detection }) {
  const history = usePredictions(d.id, d.prediction?.id);
  return (
    <Card className="flex flex-col gap-3">
      <h3 className="m-0 text-h3">Riwayat hasil AI</h3>
      {history.isPending ? (
        <Spinner />
      ) : history.isError ? (
        <Alert tone="error">{errorMessage(history.error)}</Alert>
      ) : history.data.length === 0 ? (
        <p className="m-0 text-ink-700">Belum ada hasil AI.</p>
      ) : (
        <ol className="m-0 flex list-none flex-col p-0">
          {history.data.map((p, i) => (
            <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border-subtle py-3 last:border-b-0">
              <span className="tabular min-w-[150px] text-sm">{formatDateTime(p.created_at)}</span>
              <ResultBadge label={p.label} />
              <span className="tabular text-sm font-semibold text-ink-700">{formatPercent(p.probabilities[p.label] ?? 0, 2)}</span>
              <span className="text-sm text-ink-500">
                {TRIGGER[p.trigger] ?? p.trigger} · <span className="font-mono text-mono-sm">{p.model_name} v{p.model_version}</span>
                {i === 0 ? " · terbaru" : ""}
              </span>
            </li>
          ))}
        </ol>
      )}
      <p className="m-0 text-sm text-ink-500">Analisis ulang menambah baris baru; hasil lama tetap tersimpan.</p>
    </Card>
  );
}

function VerificationHistory({ d }: { d: Detection }) {
  const me = useUser();
  const history = useVerifications(d.id, d.verification.verification_id ?? d.verification.status);
  return (
    <div className="flex flex-col gap-2">
      <h3 className="m-0 text-h3">Riwayat verifikasi</h3>
      {history.isPending ? (
        <Spinner />
      ) : history.isError ? (
        <Alert tone="error">{errorMessage(history.error)}</Alert>
      ) : history.data.length === 0 ? (
        <p className="m-0 text-[15px] text-ink-700">Belum ada verifikasi untuk rekaman ini.</p>
      ) : (
        <ol className="m-0 flex list-none flex-col p-0">
          {history.data.map((v, i) => (
            <li key={v.verification_id ?? i} className="flex flex-col gap-1 border-b border-border-subtle py-2.5 text-[15px] last:border-b-0">
              <span className="flex flex-wrap items-center gap-2">
                <VerificationBadge verified={v.status === "verified"} short />
                {v.doctor_label && <ResultBadge label={v.doctor_label} />}
              </span>
              <span className="text-sm text-ink-500">
                {formatDateTime(v.verified_at)} · oleh{" "}
                {v.verified_by === me.id ? "Anda" : <span className="font-mono text-mono-sm">dokter {v.verified_by?.slice(0, 8) ?? "—"}</span>}
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function VerifyForm({ d }: { d: Detection }) {
  const review = useReview(d.id);
  const labels = useLabels();
  const toast = useToast();
  const verified = d.verification.status === "verified";
  const aiLabel = d.prediction?.label;
  // Initial values come from the server copy; the parent remounts this form when that copy changes.
  const current = d.verification.doctor_label;
  const [choice, setChoice] = useState<string>(!current || current === aiLabel ? "same" : current);
  const [note, setNote] = useState(d.doctor_note?.text ?? "");
  const saved = d.doctor_note?.text ?? "";

  const codes = orderedLabels((labels.data ?? []).map((l) => l.code).concat(["normal", "abnormal", "poor_quality"]).filter((c, i, a) => a.indexOf(c) === i));
  const noteChanged = note !== saved;

  const verify = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await review.mutateAsync({
        verification_status: "verified",
        doctor_label: choice === "same" ? aiLabel : choice,
        ...(noteChanged ? { doctor_note: note.trim() } : {}),
      });
      toast("Verifikasi disimpan.");
    } catch {
      // shown below
    }
  };
  const saveNote = async () => {
    try {
      await review.mutateAsync({ doctor_note: note.trim() });
      toast(note.trim() ? "Catatan disimpan." : "Catatan dihapus.");
    } catch {
      // shown below
    }
  };
  const unverify = async () => {
    try {
      await review.mutateAsync({ verification_status: "unverified" });
      toast("Verifikasi dibatalkan.");
    } catch {
      // shown below
    }
  };

  return (
    <form onSubmit={verify} className="flex flex-col gap-4">
      {!d.prediction ? (
        <Alert>Verifikasi tersedia setelah ada hasil AI. Catatan untuk pasien tetap bisa disimpan.</Alert>
      ) : (
        <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
          <legend className="mb-2 p-0 text-label text-ink-700">Penilaian Anda</legend>
          {["same", ...codes].map((c) => (
            <label
              key={c}
              className={`flex cursor-pointer items-center gap-3 rounded-sm border px-3 py-2.5 ${
                choice === c ? "border-primary-600 bg-primary-50" : "border-border-control bg-surface-card hover:bg-primary-50/70 transition-colors"
              }`}
            >
              <input type="radio" name="doctor_label" value={c} checked={choice === c} onChange={() => setChoice(c)} className="size-[18px] accent-primary-600" />
              {c === "same" ? (
                <span className="flex flex-wrap items-center gap-2 text-[15px] font-semibold">
                  Sama dengan hasil AI {aiLabel && <ResultBadge label={aiLabel} />}
                </span>
              ) : (
                <ResultBadge label={c} />
              )}
            </label>
          ))}
        </fieldset>
      )}
      <TextareaField
        label="Catatan untuk pasien"
        optional
        maxLength={5000}
        rows={5}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        help="Terlihat oleh pasien. Tulis dengan bahasa awam."
      />
      {review.isError && <Alert tone="error">{errorMessage(review.error)}</Alert>}
      <div className="flex flex-col gap-2">
        {d.prediction && (
          <Button type="submit" icon={ShieldCheck} full loading={review.isPending} loadingText="Menyimpan…">
            {verified ? "Perbarui verifikasi" : "Simpan verifikasi"}
          </Button>
        )}
        <Button variant="secondary" full disabled={!noteChanged || review.isPending} onClick={() => void saveNote()}>
          Simpan catatan saja
        </Button>
        {verified && (
          <Button variant="ghost" icon={Undo2} full disabled={review.isPending} onClick={() => void unverify()}>
            Batalkan verifikasi
          </Button>
        )}
      </div>
    </form>
  );
}

function ReadOnlyReview({ d }: { d: Detection }) {
  return (
    <div className="flex flex-col gap-3">
      <Alert>
        <span className="inline-flex items-center gap-1.5">
          <Eye aria-hidden="true" className="size-4" /> Mode baca: admin tidak dapat memverifikasi atau menulis catatan.
        </span>
      </Alert>
      {d.verification.doctor_label && (
        <p className="m-0 flex flex-wrap items-center gap-2 text-[15px]">
          Penilaian dokter: <ResultBadge label={d.verification.doctor_label} />
        </p>
      )}
      <div className="flex flex-col gap-1">
        <h3 className="m-0 text-h3">Catatan untuk pasien</h3>
        {d.doctor_note ? (
          <>
            <p className="m-0 text-sm text-ink-500">{formatDateTime(d.doctor_note.updated_at)}</p>
            <p className="m-0 whitespace-pre-line">{d.doctor_note.text}</p>
          </>
        ) : (
          <p className="m-0 text-ink-700">Belum ada catatan.</p>
        )}
      </div>
    </div>
  );
}

export function ReviewPage() {
  const { id = "" } = useParams();
  const user = useUser();
  const readOnly = user.role !== "doctor";
  const base = user.role === "admin" ? "/admin/rekaman" : "/dokter";
  const detection = useDetection(id);
  const patient = usePatient(detection.data?.patient_id);

  if (detection.isPending) return <Spinner />;
  if (detection.isError) {
    const gone = detection.error instanceof ApiError && detection.error.status === 404;
    return gone ? (
      <EmptyState title="Rekaman tidak ditemukan">
        <p className="m-0 mb-4">Rekaman ini tidak ada atau sudah dihapus.</p>
        <Link to={base}>Kembali</Link>
      </EmptyState>
    ) : (
      <Alert tone="error">{errorMessage(detection.error)}</Alert>
    );
  }
  const d = detection.data;

  return (
    <>
      <nav aria-label="Lokasi" className="text-[15px]">
        <ol className="m-0 flex list-none flex-wrap items-center gap-1.5 p-0">
          <li>
            <Link to={base}>{readOnly ? "Rekaman" : "Antrean tinjauan"}</Link>
          </li>
          <li aria-hidden="true">
            <ChevronRight className="size-4 text-ink-500" />
          </li>
          <li aria-current="page" className="text-ink-700">
            {patient.data?.full_name ?? "Pasien"}, {formatDateTime(d.created_at)}
          </li>
        </ol>
      </nav>
      <h1 className="sr-only">Tinjau rekaman</h1>

      <div className="flex flex-wrap items-start gap-6 max-sm:gap-4">
        <div className="flex min-w-0 flex-[999_1_560px] flex-col gap-6 max-sm:gap-4">
          <PatientCard d={d} patient={patient.data} />
          <Card className="flex flex-col gap-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="m-0 text-h3">Rekaman</h3>
              <p className="m-0 text-sm text-ink-500">Spasi: putar/jeda · ← →: 5 detik</p>
            </div>
            <AudioPlayer
              url={d.audio_url}
              sourceKey={d.id}
              durationHint={d.audio.duration_sec}
              windows={d.prediction?.windows}
              onRefreshUrl={() => detection.refetch()}
            />
          </Card>
          <AiResult d={d} readOnly={readOnly} />
          <PredictionHistory d={d} />
        </div>
        <div className="flex min-w-0 flex-[1_1_380px] flex-col gap-6 max-sm:gap-4 lg:sticky lg:top-6">
          <Card className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="m-0 text-h2">Verifikasi</h2>
              <VerificationBadge verified={d.verification.status === "verified"} short />
            </div>
            {readOnly ? (
              <ReadOnlyReview d={d} />
            ) : (
              <VerifyForm key={`${d.prediction?.id}:${d.verification.verification_id}:${d.verification.status}:${d.doctor_note?.updated_at}`} d={d} />
            )}
            <div className="border-t border-border-subtle pt-4">
              <VerificationHistory d={d} />
            </div>
          </Card>
          <Card className="flex flex-col gap-1" padding="p-5">
            <h3 className="m-0 text-h3">Akses tercatat</h3>
            <p className="m-0 text-[15px] text-ink-700">Setiap kali rekaman ini dibuka atau diubah, tercatat di log audit.</p>
          </Card>
        </div>
      </div>
    </>
  );
}

