import { formatPercent } from "../../lib/format";
import { labelMeta, orderedLabels } from "../../lib/labels";
import type { Probabilities } from "../../lib/types";

const FILL: Record<string, string> = {
  normal: "bg-normal-bar",
  abnormal: "bg-abnormal-bar",
  // Hatched, so it is not told apart from "abnormal" by hue alone.
  poor: "bg-[repeating-linear-gradient(135deg,var(--color-poor-bar)_0_4px,var(--color-poor-hatch)_4px_7px)]",
  other: "bg-ink-500",
  pending: "bg-ink-500",
};

export function ProbabilityBars({ probabilities, decimals = 0, compact }: { probabilities: Probabilities; decimals?: number; compact?: boolean }) {
  const codes = orderedLabels(Object.keys(probabilities));
  return (
    <ul className="m-0 flex list-none flex-col gap-3 p-0">
      {codes.map((code) => {
        const meta = labelMeta(code);
        const p = probabilities[code] ?? 0;
        return (
          <li
            key={code}
            className={`grid items-center gap-3 text-sm leading-5 ${
              compact ? "grid-cols-[96px_minmax(0,1fr)_48px]" : "grid-cols-[minmax(150px,1fr)_minmax(0,3fr)_64px]"
            }`}
          >
            <span className="font-semibold text-ink-700">{meta.text}</span>
            <span className="block h-3 overflow-hidden rounded-full bg-surface-sunken" aria-hidden="true">
              <span className={`block h-full rounded-full ${FILL[meta.tone]}`} style={{ width: `${Math.max(1, p * 100)}%` }} />
            </span>
            <span className="tabular text-right font-semibold">{formatPercent(p, decimals)}</span>
          </li>
        );
      })}
    </ul>
  );
}
