import { useQueryClient } from "@tanstack/react-query";
import { FileAudio } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { ApiError } from "../lib/api";
import { errorMessage } from "../lib/errors";
import { formatBytes } from "../lib/format";
import { SITE_TEXT } from "../lib/labels";
import { keys } from "../lib/queries";
import { precheck, uploadRecording } from "../lib/upload";
import { Button } from "./ui/Button";
import { Alert } from "./ui/Feedback";
import { SelectField } from "./ui/Field";
import { useToast } from "./ui/Toast";
import { UploadDropzone } from "./ui/UploadDropzone";

type State = { step: "idle" } | { step: "uploading"; file: File; progress: number } | { step: "error"; message: string };

interface Props {
  /** Doctors upload on behalf of a patient. */
  patientId?: string;
  /** Where to go after a successful upload. */
  resultPath: (id: string) => string;
}

function useIsNarrow(): boolean {
  const query = "(max-width: 639px), (pointer: coarse)";
  const [narrow, setNarrow] = useState(() => typeof window !== "undefined" && window.matchMedia?.(query).matches === true);
  useEffect(() => {
    const mq = window.matchMedia?.(query);
    if (!mq) return;
    const on = () => setNarrow(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return narrow;
}

export function UploadPanel({ patientId, resultPath }: Props) {
  const [state, setState] = useState<State>({ step: "idle" });
  const [site, setSite] = useState("");
  const abort = useRef<AbortController | null>(null);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const narrow = useIsNarrow();

  useEffect(() => () => abort.current?.abort(), []);

  const start = async (file: File) => {
    const pre = precheck(file);
    if (pre) {
      setState({ step: "error", message: errorMessage(new ApiError(422, pre, "")) });
      return;
    }
    abort.current = new AbortController();
    setState({ step: "uploading", file, progress: 0 });
    try {
      const d = await uploadRecording(file, {
        patientId,
        auscultationSite: site || undefined,
        signal: abort.current.signal,
        onProgress: (p) => setState((s) => (s.step === "uploading" ? { ...s, progress: p } : s)),
      });
      void qc.invalidateQueries({ queryKey: keys.detections });
      toast("Rekaman terunggah. Hasil AI muncul dalam beberapa detik.");
      navigate(resultPath(d.id));
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") {
        setState({ step: "idle" });
        return;
      }
      setState({ step: "error", message: errorMessage(e) });
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {state.step === "uploading" ? (
        <div className="flex flex-col gap-3 rounded-lg border border-glass-border bg-linear-to-b from-primary-50/90 to-white/70 p-5">
          {/* Announce phases only, not every percent. */}
          <p role="status" className="sr-only">
            {state.progress < 1 ? "Mengunggah rekaman" : "Memeriksa rekaman"}
          </p>
          <div className="flex items-center gap-3">
            <FileAudio aria-hidden="true" className="size-6 shrink-0 text-primary-600" strokeWidth={1.75} />
            <div className="min-w-0 flex-1">
              <p className="m-0 truncate font-semibold">{state.file.name}</p>
              <p className="m-0 text-sm text-ink-500">
                {formatBytes(state.file.size)} · {state.progress < 1 ? `mengunggah ${Math.round(state.progress * 100)}%` : "memeriksa rekaman…"}
              </p>
            </div>
          </div>
          <div
            role="progressbar"
            aria-label="Kemajuan unggahan"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={state.progress < 1 ? Math.round(state.progress * 100) : undefined}
            aria-valuetext={state.progress < 1 ? `${Math.round(state.progress * 100)}%` : "Memeriksa rekaman"}
            className="h-2 w-full overflow-hidden rounded-full bg-white/80 ring-1 ring-border-subtle"
          >
            <div
              className={`h-full rounded-full bg-linear-to-r from-primary-600 to-aqua-300 transition-[width] duration-200 ${state.progress >= 1 ? "animate-pulse" : ""}`}
              style={{ width: `${Math.max(4, state.progress * 100)}%` }}
            />
          </div>
          <div>
            <Button variant="secondary" size="sm" onClick={() => abort.current?.abort()}>
              Batalkan
            </Button>
          </div>
        </div>
      ) : (
        <UploadDropzone onFile={(f) => void start(f)} compact={narrow} />
      )}
      {state.step === "error" && <Alert tone="error">{state.message}</Alert>}
      <div className="max-w-[320px]">
        <SelectField label="Titik perekaman" optional value={site} onChange={(e) => setSite(e.target.value)} disabled={state.step === "uploading"}>
          <option value="">Tidak tahu / tidak diisi</option>
          {Object.entries(SITE_TEXT).map(([code, text]) => (
            <option key={code} value={code}>
              {text}
            </option>
          ))}
        </SelectField>
      </div>
    </div>
  );
}
