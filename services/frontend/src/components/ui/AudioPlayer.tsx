import { Pause, Play, RotateCw } from "lucide-react";
import { useCallback, useEffect, useEffectEvent, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { decodePeaks, poolPeaks } from "../../lib/audio";
import { formatClock } from "../../lib/format";
import { labelMeta } from "../../lib/labels";
import type { PredictionWindow } from "../../lib/types";

const BAND: Record<string, string> = {
  normal: "bg-normal-bar",
  abnormal: "bg-abnormal-bar",
  poor: "bg-[repeating-linear-gradient(135deg,var(--color-poor-bar)_0_4px,var(--color-poor-hatch)_4px_7px)]",
  other: "bg-ink-500",
  pending: "bg-ink-500",
};

interface Props {
  /** Presigned URL (expires in minutes): the file is downloaded once and played from memory. */
  url: string | null;
  /** Identifies the recording; a refreshed URL for the same recording does not reload the player. */
  sourceKey: string;
  durationHint: number;
  windows?: PredictionWindow[] | null;
  compact?: boolean;
  /** Fetch a fresh presigned URL (the old one may have expired) before retrying. */
  onRefreshUrl?: () => Promise<unknown>;
}

type Load = { state: "loading" } | { state: "ready"; src: string; peaks: number[] } | { state: "error" };

export function AudioPlayer(props: Props) {
  // A new recording gets a fresh player (state, object URL, position).
  return <Player key={props.sourceKey} {...props} />;
}

function Player({ url, durationHint, windows, compact, onRefreshUrl }: Props) {
  const audio = useRef<HTMLAudioElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ attempt: number; load: Load } | null>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(durationHint);
  // Peaks are decoded once at high resolution; the bar count follows the width actually available.
  const RESOLUTION = 192;
  const wave = useRef<HTMLDivElement>(null);
  const [waveWidth, setWaveWidth] = useState(0);
  const bars = waveWidth > 0 ? Math.max(16, Math.min(compact ? 64 : 110, Math.floor(waveWidth / 5))) : compact ? 48 : 72;
  const currentUrl = useEffectEvent(() => url);

  useEffect(() => {
    const el = wave.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([entry]) => setWaveWidth(Math.round(entry?.contentRect.width ?? 0)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const load: Load = !url ? { state: "error" } : result?.attempt === attempt ? result.load : { state: "loading" };

  useEffect(() => {
    const source = currentUrl();
    if (!source) return;
    let objectUrl: string | null = null;
    const ctrl = new AbortController();
    (async () => {
      try {
        const res = await fetch(source, { signal: ctrl.signal, credentials: "omit" });
        if (!res.ok) throw new Error(`audio ${res.status}`);
        const data = await res.arrayBuffer();
        objectUrl = URL.createObjectURL(new Blob([data], { type: res.headers.get("Content-Type") ?? "audio/wav" }));
        let peaks: number[] = [];
        try {
          const decoded = await decodePeaks(data, RESOLUTION);
          peaks = decoded.peaks;
          if (decoded.duration > 0 && !ctrl.signal.aborted) setDuration(decoded.duration);
        } catch {
          // The browser cannot decode this codec for drawing; playback may still work.
        }
        if (!ctrl.signal.aborted) setResult({ attempt, load: { state: "ready", src: objectUrl, peaks } });
      } catch {
        if (!ctrl.signal.aborted) setResult({ attempt, load: { state: "error" } });
      }
    })();
    return () => {
      ctrl.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [attempt]);

  // Smooth position while playing.
  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const tick = () => {
      if (audio.current) setTime(audio.current.currentTime);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing]);

  const seek = useCallback(
    (t: number) => {
      const el = audio.current;
      const clamped = Math.max(0, Math.min(duration, t));
      if (el) el.currentTime = clamped;
      setTime(clamped);
    },
    [duration],
  );

  const toggle = useCallback(() => {
    const el = audio.current;
    if (!el) return;
    if (el.paused) void el.play();
    else el.pause();
  }, []);

  const retry = async () => {
    try {
      await onRefreshUrl?.();
    } finally {
      setAttempt((n) => n + 1);
    }
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === " " && (e.target as HTMLElement).tagName !== "BUTTON") {
      e.preventDefault();
      toggle();
    } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      seek(time + (e.key === "ArrowLeft" ? -5 : 5));
    }
  };

  const onWavePointer = (e: PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    seek(((e.clientX - rect.left) / rect.width) * duration);
  };

  const fraction = duration > 0 ? Math.min(1, time / duration) : 0;
  const peaks = load.state === "ready" && load.peaks.length ? poolPeaks(load.peaks, bars) : Array.from({ length: bars }, () => 0.08);

  if (load.state === "error") {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 rounded-md bg-danger-50 px-4 py-3 text-[15px] text-danger-600">
        Rekaman tidak bisa dimuat.
        <button type="button" onClick={() => void retry()} className="inline-flex items-center gap-1.5 font-semibold text-danger-600 underline">
          <RotateCw aria-hidden="true" className="size-4" /> Coba lagi
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2.5 rounded-md border border-glass-border bg-white/55 p-4 max-sm:p-3" onKeyDown={onKey}>
      {load.state === "ready" && (
        <audio
          ref={audio}
          src={load.src}
          preload="auto"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => {
            setPlaying(false);
            setTime(duration);
          }}
          onLoadedMetadata={(e) => Number.isFinite(e.currentTarget.duration) && setDuration(e.currentTarget.duration)}
          onTimeUpdate={(e) => !playing && setTime(e.currentTarget.currentTime)}
        />
      )}
      <div className={`flex items-center ${compact ? "gap-3" : "gap-4"}`}>
        <button
          type="button"
          onClick={toggle}
          disabled={load.state !== "ready"}
          aria-label={playing ? "Jeda rekaman" : "Putar rekaman"}
          className={`grid size-[52px] shrink-0 place-items-center rounded-full border border-primary-700 bg-linear-to-b from-primary-600 to-primary-700 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] transition-shadow hover:shadow-glow disabled:opacity-60 ${
            playing ? "animate-pulse-ring" : ""
          }`}
        >
          {playing ? <Pause aria-hidden="true" className="size-[22px]" fill="currentColor" /> : <Play aria-hidden="true" className="ml-0.5 size-[22px]" fill="currentColor" />}
        </button>
        <div
          ref={wave}
          className={`relative flex min-w-0 flex-1 cursor-pointer items-center gap-[2px] ${compact ? "h-12" : "h-16"} ${load.state === "loading" ? "animate-pulse" : ""}`}
          onPointerDown={onWavePointer}
          aria-hidden="true"
        >
          {peaks.map((p, i) => (
            <div
              key={i}
              className={`min-w-0 flex-1 rounded-full transition-colors duration-150 ${
                (i + 0.5) / peaks.length <= fraction ? "bg-linear-to-t from-primary-700 to-primary-600" : "bg-aqua-300/75"
              }`}
              style={{ height: `${Math.max(6, p * 100)}%` }}
            />
          ))}
          {load.state === "ready" && (
            <div className="pointer-events-none absolute -inset-y-1 w-0.5 rounded-full bg-ink-900" style={{ left: `${fraction * 100}%` }}>
              <span className="absolute -top-1 left-1/2 size-2 -translate-x-1/2 rounded-full bg-ink-900 ring-2 ring-white" />
            </div>
          )}
        </div>
        {!compact && (
          <span className="tabular min-w-[104px] text-right text-sm font-semibold text-ink-700 max-sm:hidden">
            {formatClock(time)} / {formatClock(duration)}
          </span>
        )}
      </div>
      {/* Time under the waveform when there is no room beside it. */}
      <div className={`tabular flex justify-between text-sm font-semibold text-ink-700 ${compact ? "" : "sm:hidden"}`}>
        <span>{formatClock(time)}</span>
        <span>{formatClock(duration)}</span>
      </div>
      <input
        type="range"
        min={0}
        max={duration || 0}
        step={0.1}
        value={time}
        onChange={(e) => seek(Number(e.target.value))}
        disabled={load.state !== "ready"}
        aria-label="Posisi pemutaran"
        aria-valuetext={`${formatClock(time)} dari ${formatClock(duration)}`}
        className="m-0 w-full accent-primary-600"
      />
      {load.state === "loading" && <p className="m-0 text-sm text-ink-500">Memuat rekaman…</p>}
      {windows && windows.length > 0 && duration > 0 && (
        <div className={compact ? "" : "mr-[120px] ml-[68px] max-sm:mx-0"}>
          <div className="relative h-2" aria-hidden="true">
            {windows.map((w) => (
              <span
                key={w.index}
                title={`Jendela ${w.index + 1}: ${labelMeta(w.label).text}`}
                className={`absolute inset-y-0 rounded-full ${BAND[labelMeta(w.label).tone]}`}
                style={{
                  left: `${(w.start_sec / duration) * 100}%`,
                  width: `calc(${((w.end_sec - w.start_sec) / duration) * 100}% - 4px)`,
                }}
              />
            ))}
          </div>
          <p className="m-0 mt-1.5 text-caption text-ink-500">Pita di bawah gelombang = jendela analisis AI, diwarnai sesuai hasil tiap jendela.</p>
        </div>
      )}
    </div>
  );
}
