import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";

interface Props {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  actions?: ReactNode;
  wide?: boolean;
}

/** Native <dialog>: modal, focus trapped by the browser, Esc closes, focus returns to the opener. */
export function Dialog({ open, title, onClose, children, actions, wide }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal?.();
    if (!open && el.open) el.close?.();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className={`m-auto w-[calc(100%-32px)] rounded-lg border border-border-subtle bg-surface-card p-0 text-ink-900 shadow-dialog backdrop:bg-ink-900/40 backdrop:backdrop-blur-[3px] ${
        wide ? "max-w-[640px]" : "max-w-[480px]"
      }`}
    >
      {open && (
        <div className="flex flex-col gap-4 p-6 max-sm:p-4">
          <div className="flex items-start justify-between gap-3">
            <h2 id={titleId} className="m-0 text-xl leading-7 font-bold">
              {title}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup"
              className="-mt-1 -mr-1 grid size-11 shrink-0 place-items-center rounded-sm text-ink-700 hover:bg-surface-sunken"
            >
              <X aria-hidden="true" className="size-5" strokeWidth={1.75} />
            </button>
          </div>
          <div className="text-ink-700">{children}</div>
          {actions && <div className="flex flex-wrap justify-end gap-3">{actions}</div>}
        </div>
      )}
    </dialog>
  );
}
