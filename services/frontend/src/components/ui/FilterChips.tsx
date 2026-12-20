export interface ChipOption {
  value: string;
  text: string;
  count?: number;
}

/** One-choice filter as a row of toggle buttons (aria-pressed). Scrolls sideways on narrow screens. */
export function FilterChips({ label, options, value, onChange }: { label: string; options: ChipOption[]; value: string; onChange: (v: string) => void }) {
  return (
    <div role="group" aria-label={label} className="relative -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value || "all"}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(o.value)}
            className={`inline-flex h-9 shrink-0 items-center gap-2 rounded-full border px-3.5 text-sm font-semibold whitespace-nowrap transition-colors ${
              active ? "border-primary-600 bg-primary-600 text-white" : "border-border-control bg-surface-card text-ink-700 hover:bg-primary-50"
            }`}
          >
            {o.text}
            {o.count !== undefined && (
              <>
                <span aria-hidden="true" className={`tabular rounded-full px-1.5 text-[13px] leading-5 ${active ? "bg-primary-700" : "bg-surface-sunken text-ink-700"}`}>
                  {o.count}
                </span>
                <span className="sr-only">, {o.count} rekaman</span>
              </>
            )}
          </button>
        );
      })}
    </div>
  );
}
