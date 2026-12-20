import { CircleCheck, CircleDashed, CircleX, Clock, Info, ShieldCheck, TriangleAlert, type LucideIcon, type LucideProps } from "lucide-react";
import { labelMeta, type Tone } from "../../lib/labels";
import type { Detection } from "../../lib/types";

/** Broken trace: "recording not clear". Same geometry as the design system's icon. */
export function WaveOffIcon(props: LucideProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={props.size ?? 24}
      height={props.size ?? 24}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={props.strokeWidth ?? 1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={props.className}
    >
      <path d="M2 12h3l2-5 2 10 2-5h1" />
      <path d="M16 12h1.5" />
      <path d="M20.5 12H22" />
    </svg>
  );
}

const TONES: Record<Tone | "verified" | "unverified", { cls: string; icon: LucideIcon | typeof WaveOffIcon }> = {
  normal: { cls: "text-normal-fg bg-normal-bg border-normal-border", icon: CircleCheck },
  abnormal: { cls: "text-abnormal-fg bg-abnormal-bg border-abnormal-border", icon: TriangleAlert },
  poor: { cls: "text-poor-fg bg-poor-bg border-poor-border", icon: WaveOffIcon },
  pending: { cls: "text-ink-700 bg-surface-card border-dashed border-border-control", icon: Clock },
  other: { cls: "text-ink-700 bg-surface-sunken border-border-subtle", icon: Info },
  verified: { cls: "text-white bg-primary-600 border-primary-600", icon: ShieldCheck },
  unverified: { cls: "text-ink-700 bg-surface-card border-border-control", icon: CircleDashed },
};

function Pill({ tone, text, large }: { tone: keyof typeof TONES; text: string; large?: boolean }) {
  const { cls, icon: Icon } = TONES[tone];
  return (
    <span
      className={`inline-flex w-fit items-center gap-1.5 rounded-full border font-semibold whitespace-nowrap ${
        large ? "h-9 pr-4 pl-3 text-base leading-5" : "h-7 pr-3 pl-2.5 text-sm leading-5"
      } ${cls}`}
    >
      <Icon aria-hidden="true" className={large ? "size-5" : "size-4"} strokeWidth={1.75} />
      {text}
    </span>
  );
}

/** AI result label (normal / abnormal / poor_quality / newer model labels). */
export function ResultBadge({ label, large }: { label: string; large?: boolean }) {
  const meta = labelMeta(label);
  return <Pill tone={meta.tone} text={meta.text} large={large} />;
}

/** Result of a detection, including the states without a result yet. */
export function DetectionBadge({ detection, large }: { detection: Pick<Detection, "status" | "prediction">; large?: boolean }) {
  if (detection.prediction) return <ResultBadge label={detection.prediction.label} large={large} />;
  if (detection.status === "failed") {
    const { cls } = TONES.poor;
    return (
      <span
        className={`inline-flex h-7 w-fit items-center gap-1.5 rounded-full border pr-3 pl-2.5 text-sm leading-5 font-semibold whitespace-nowrap ${cls}`}
      >
        <CircleX aria-hidden="true" className="size-4" strokeWidth={1.75} />
        Tidak bisa dianalisis
      </span>
    );
  }
  return <Pill tone="pending" text="Sedang dianalisis" large={large} />;
}

export function VerificationBadge({ verified, short }: { verified: boolean; short?: boolean }) {
  return verified ? (
    <Pill tone="verified" text={short ? "Ditinjau" : "Ditinjau dokter"} />
  ) : (
    <Pill tone="unverified" text={short ? "Belum ditinjau" : "Belum ditinjau dokter"} />
  );
}
