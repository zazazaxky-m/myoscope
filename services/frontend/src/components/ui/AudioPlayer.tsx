import { Pause, Play, RotateCw } from "lucide-react";
import { useCallback, useEffect, useEffectEvent, useId, useRef, useState, type KeyboardEvent } from "react";
import { decodePeaks, poolPeaks } from "../../lib/audio";
import { formatClock } from "../../lib/format";
import { labelMeta } from "../../lib/labels";
import type { PredictionWindow } from "../../lib/types";
import { envelopePath } from "./Trace";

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

/** Second marks on the time axis: as many as fit, on a round step. */
export function timeTicks(duration: number, width: number): number[] {
  if (duration <= 0) return [0];
  const fit = Math.max(2, Math.floor(width / 52));
  const step = [1, 2, 5, 10, 15, 30, 60].find((s) => duration / s <= fit) ?? 60;
  const ticks: number[] = [];
  for (let t = 0; t <= duration + 1e-6; t += step) ticks.push(Math.round(t));
  return ticks;
}

export function AudioPlayer(props: Props) {
  // A new recording gets a fresh player (state, object URL, position).
  return <Player key={props.sourceKey} {...props} />;
}

function Player({ url, durationHint, windows, compact, onRefreshUrl }: Props) {
  const audio = useRef<HTMLAudioElement>(null);
  const trace = useRef<HTMLDivElement>(null);
  const clipId = `clip-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ attempt: number; load: Load } | null>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(durationHint);
  const [width, setWidth] = useState(0);
  const currentUrl = useEffectEvent(() => url);

  const load: Load = !url ? { state: "error" } : result?.attempt === attempt ? result.load : { state: "loading" };

  useEffect(() => {
    const el = trace.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.round(entry?.contentRect.width ?? 0)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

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
          const decoded = await decodePeaks(data, 600);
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
    if (e.key === " ") {
      e.preventDefault();
      toggle();
    } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      seek(time + (e.key === "ArrowLeft" ? -5 : 5));
    }
  };

  if (load.state === "error") {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 rounded-sm bg-danger-50 px-4 py-3 text-[15px] text-danger-600">
        Rekaman tidak bisa dimuat.
        <button type="button" onClick={() => void retry()} className="inline-flex items-center gap-1.5 font-semibold text-danger-600 underline">
          <RotateCw aria-hidden="true" className="size-4" /> Coba lagi
        </button>
      </div>
    );
  }

  const ready = load.state === "ready";
  const fraction = duration > 0 ? Math.min(1, time / duration) : 0;
  const points = Math.max(60, Math.min(600, Math.floor((width || 600) / 2)));
  const peaks = ready && load.peaks.length ? poolPeaks(load.peaks, points) : [];
  const path = envelopePath(peaks);
  const ticks = timeTicks(duration, width || 600);

  return (
    <div className="flex flex-col gap-2">
      {ready && (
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

      {/* The trace on chart paper. An invisible range input on top makes it draggable, keyboard
          operable (←/→ 5 s, Space plays) and announced as a slider. */}
      <div
        ref={trace}
        className={`chart-grid relative overflow-hidden rounded-sm border border-border-subtle has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-focus-ring ${
          compact ? "h-24" : "h-32"
        }`}
      >
        {ticks.slice(1).map((t) => (
          <span key={t} aria-hidden="true" className="absolute inset-y-0 w-px bg-primary-100" style={{ left: `${(t / duration) * 100}%` }} />
        ))}
        <svg aria-hidden="true" viewBox="0 0 1000 100" preserveAspectRatio="none" className={`absolute inset-0 size-full ${ready ? "" : "animate-pulse"}`}>
          <defs>
            <clipPath id={clipId}>
              <rect x="0" y="0" width={fraction * 1000} height="100" />
            </clipPath>
          </defs>
          <line x1="0" x2="1000" y1="50" y2="50" className="stroke-primary-600/40" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          <path d={path} className="fill-primary-600/30" />
          <path d={path} className="fill-primary-600" clipPath={`url(#${clipId})`} />
        </svg>
        {ready && <span aria-hidden="true" className="absolute inset-y-0 w-0.5 bg-ink-900" style={{ left: `${fraction * 100}%` }} />}
        <input
          type="range"
          min={0}
          max={duration || 0}
          step={0.1}
          value={time}
          onChange={(e) => seek(Number(e.target.value))}
          onKeyDown={onKey}
          disabled={!ready}
          aria-label="Posisi pemutaran"
          aria-valuetext={`${formatClock(time)} dari ${formatClock(duration)}`}
          className="absolute inset-0 m-0 size-full cursor-pointer opacity-0 disabled:cursor-progress"
        />
      </div>

      {/* Time axis in seconds */}
      <div aria-hidden="true" className="relative h-4 text-caption text-ink-500">
        {ticks.map((t, i) => (
          <span key={t} className={`tabular absolute top-0 ${i === 0 ? "" : "-translate-x-1/2"}`} style={{ left: `${(t / (duration || 1)) * 100}%` }}>
            {t === 0 ? "0 s" : t}
          </span>
        ))}
      </div>

      {windows && windows.length > 0 && duration > 0 && (
        <div className="flex flex-col gap-1">
          <div className="relative h-1.5" aria-hidden="true">
            {windows.map((w) => (
              <span
                key={w.index}
                title={`Jendela ${w.index + 1}: ${labelMeta(w.label).text}`}
                className={`absolute inset-y-0 rounded-full ${BAND[labelMeta(w.label).tone]}`}
                style={{
                  left: `${(w.start_sec / duration) * 100}%`,
                  width: `calc(${((w.end_sec - w.start_sec) / duration) * 100}% - 3px)`,
                }}
              />
            ))}
          </div>
          <p className="m-0 text-caption text-ink-500">Garis berwarna: jendela analisis AI, diwarnai sesuai hasil tiap jendela.</p>
        </div>
      )}

      <div className="mt-1 flex items-center gap-3">
        <button
          type="button"
          onClick={toggle}
          disabled={!ready}
          aria-label={playing ? "Jeda rekaman" : "Putar rekaman"}
          className={`grid size-12 shrink-0 place-items-center rounded-full bg-primary-600 text-white transition-colors hover:bg-primary-700 disabled:opacity-50 ${
            playing ? "animate-pulse-ring" : ""
          }`}
        >
          {playing ? <Pause aria-hidden="true" className="size-5" fill="currentColor" /> : <Play aria-hidden="true" className="ml-0.5 size-5" fill="currentColor" />}
        </button>
        <span className="tabular text-[15px] font-semibold text-ink-900">
          {formatClock(time)} <span className="font-normal text-ink-500">/ {formatClock(duration)}</span>
        </span>
        {!ready && <span className="text-sm text-ink-500">Memuat rekaman…</span>}
      </div>
    </div>
  );
}
