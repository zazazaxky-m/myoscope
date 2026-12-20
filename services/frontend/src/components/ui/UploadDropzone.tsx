import { Upload } from "lucide-react";
import { useId, useRef, useState, type DragEvent } from "react";
import { ACCEPTED_AUDIO } from "../../lib/upload";
import { HeartTrace } from "./Layout";

interface Props {
  onFile: (file: File) => void;
  disabled?: boolean;
  /** Phones have no drag & drop: show only the button. */
  compact?: boolean;
}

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
          className="flex h-12 items-center justify-center gap-2 rounded-sm border border-primary-700 bg-linear-to-b from-primary-600 to-primary-700 text-base font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] active:translate-y-px disabled:opacity-60"
        >
          <Upload aria-hidden="true" className="size-5" strokeWidth={1.75} />
          Pilih file rekaman
        </button>
        <p id={hintId} className="m-0 text-sm text-ink-500">
          WAV, MP3, M4A, FLAC, OGG · 3–120 detik · maks. 20 MB
        </p>
        {hidden}
      </div>
    );
  }

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop}
      className={`relative flex flex-col items-center gap-3 overflow-hidden rounded-lg border-2 border-dashed px-6 py-9 text-center transition-[background-color,border-color,box-shadow] duration-200 ${
        over ? "border-primary-600 bg-primary-100/70 shadow-glow" : "border-primary-600/35 bg-linear-to-b from-primary-50/90 to-white/60 hover:border-primary-600/60"
      }`}
    >
      <HeartTrace className="pointer-events-none absolute top-[50px] left-1/2 h-12 w-80 -translate-x-1/2 text-aqua-300/60" />
      <span className={`relative grid size-14 place-items-center rounded-full bg-white text-primary-600 shadow-card ring-1 ring-primary-100 ${over ? "animate-pulse-ring" : ""}`}>
        <Upload aria-hidden="true" className="size-6" strokeWidth={1.75} />
      </span>
      <p className="relative m-0 text-lg leading-[26px] font-semibold">{over ? "Lepaskan untuk mengunggah" : "Tarik file rekaman ke sini"}</p>
      <p id={hintId} className="relative m-0 text-sm text-ink-500">
        WAV, MP3, M4A, FLAC, OGG · 3–120 detik · maks. 20 MB
      </p>
      <button
        type="button"
        disabled={disabled}
        onClick={() => input.current?.click()}
        aria-describedby={hintId}
        className="relative mt-1 inline-flex h-11 items-center rounded-sm border border-border-control bg-white/90 px-[18px] text-[15px] font-semibold text-primary-700 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)] transition-colors hover:bg-primary-50 disabled:opacity-60"
      >
        Pilih file
      </button>
      {hidden}
    </div>
  );
}
