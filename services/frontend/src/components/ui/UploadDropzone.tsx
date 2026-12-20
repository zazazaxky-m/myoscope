import { Upload } from "lucide-react";
import { useId, useRef, useState, type DragEvent } from "react";
import { ACCEPTED_AUDIO } from "../../lib/upload";
import { PcgIllustration } from "./Trace";

interface Props {
  onFile: (file: File) => void;
  disabled?: boolean;
  /** Phones have no drag & drop: show only the button. */
  compact?: boolean;
}

const HINT = "WAV, MP3, M4A, FLAC atau OGG, 3–120 detik, paling besar 20 MB.";

export function UploadDropzone({ onFile, disabled, compact }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const hintId = useId();
  const [over, setOver] = useState(false);

  const pick = (files: FileList | null) => {
    const file = files?.[0];
    if (file) onFile(file);
    if (input.current) input.current.value = "";
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    if (!disabled) pick(e.dataTransfer.files);
  };

  const hidden = (
    <input
      ref={input}
      type="file"
      accept={ACCEPTED_AUDIO}
      className="sr-only"
      tabIndex={-1}
      aria-hidden="true"
      onChange={(e) => pick(e.target.files)}
      disabled={disabled}
    />
  );

  if (compact) {
    return (
      <div className="flex flex-col gap-2">
        <button
          type="button"
          disabled={disabled}
          onClick={() => input.current?.click()}
          aria-describedby={hintId}
          className="flex h-12 items-center justify-center gap-2 rounded-sm bg-primary-600 text-base font-semibold text-white hover:bg-primary-700 active:translate-y-px disabled:opacity-60"
        >
          <Upload aria-hidden="true" className="size-5" strokeWidth={1.75} />
          Pilih file rekaman
        </button>
        <p id={hintId} className="m-0 text-sm text-ink-500">
          {HINT}
        </p>
        {hidden}
      </div>
    );
  }

  // An empty monitor line waiting for a signal; dragging a file over it brings the trace in.
  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop}
      className={`chart-grid relative isolate flex min-h-56 flex-col items-center justify-center gap-2 overflow-hidden rounded-md border-2 border-dashed px-6 py-8 text-center transition-colors ${
        over ? "border-primary-600" : "border-border-control"
      }`}
    >
      {over ? (
        <PcgIllustration draw cycles={4} className="absolute inset-x-0 top-1/2 -z-10 h-24 -translate-y-1/2 text-primary-600/25" />
      ) : (
        <span aria-hidden="true" className="absolute inset-x-0 top-1/2 -z-10 h-0.5 -translate-y-1/2 bg-primary-600/25" />
      )}
      <div className="flex flex-col items-center gap-2 rounded-md bg-surface-card/90 px-6 py-4">
        <Upload aria-hidden="true" className="size-7 text-primary-600" strokeWidth={1.75} />
        <p className="m-0 text-lg leading-[26px] font-semibold">{over ? "Lepaskan untuk mengunggah" : "Tarik file rekaman ke sini"}</p>
        <p id={hintId} className="m-0 max-w-[340px] text-sm text-ink-500">
          {HINT}
        </p>
        <button
          type="button"
          disabled={disabled}
          onClick={() => input.current?.click()}
          aria-describedby={hintId}
          className="mt-1 inline-flex h-11 items-center rounded-sm border border-border-control bg-surface-card px-[18px] text-[15px] font-semibold text-primary-700 transition-colors hover:bg-primary-50 disabled:opacity-60"
        >
          Pilih file
        </button>
      </div>
      {hidden}
    </div>
  );
}
