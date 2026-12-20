export interface ChipOption {
  value: string;
  text: string;
  count?: number;
}

/** One-choice filter as a segmented toggle group (aria-pressed). Scrolls sideways on narrow screens. */
export function FilterChips({ label, options, value, onChange }: { label: string; options: ChipOption[]; value: string; onChange: (v: string) => void }) {
  return (
    <div className="relative max-w-full overflow-x-auto">
      <div role="group" aria-label={label} className="inline-flex gap-0.5 rounded-sm border border-border-subtle bg-surface-page p-0.5">
        {options.map((o) => {
          const active = o.value === value;
          return (
            <button
              key={o.value || "all"}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(o.value)}
              className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[5px] px-3 text-[13px] font-semibold whitespace-nowrap transition-colors max-sm:h-9 ${
                active ? "bg-surface-card text-ink-900 shadow-xs" : "text-ink-700 hover:text-ink-900"
              }`}
            >
              {o.text}
              {o.count !== undefined && (
                <>
                  <span aria-hidden="true" className={`tabular rounded px-1.5 text-xs leading-[18px] ${active ? "bg-primary-50 text-primary-700" : "bg-surface-sunken text-ink-700"}`}>
                    {o.count}
                  </span>
                  <span className="sr-only">, {o.count} rekaman</span>
                </>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
