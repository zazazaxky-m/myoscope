import { CircleCheck, X } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

interface ToastItem {
  id: number;
  text: string;
}

const ToastContext = createContext<(text: string) => void>(() => {});

let nextId = 1;

/** Short confirmations after a successful action. Errors that need action stay on the page. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const show = useCallback((text: string) => setItems((list) => [...list, { id: nextId++, text }]), []);
  const dismiss = useCallback((id: number) => setItems((list) => list.filter((t) => t.id !== id)), []);
  const value = useMemo(() => show, [show]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed right-4 bottom-4 z-50 flex flex-col gap-3 max-sm:right-3 max-sm:bottom-24 max-sm:left-3">
        {items.map((t) => (
          <Toast key={t.id} item={t} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

function Toast({ item, onDismiss }: { item: ToastItem; onDismiss: (id: number) => void }) {
  useEffect(() => {
    const t = window.setTimeout(() => onDismiss(item.id), 5000);
    return () => window.clearTimeout(t);
  }, [item.id, onDismiss]);
  return (
    <div
      role="status"
      className="pointer-events-auto flex w-[360px] max-w-full animate-fade-up items-start gap-3 rounded-md border border-white/10 bg-ink-900/90 px-4 py-3.5 text-[15px] leading-[22px] text-white shadow-dialog backdrop-blur-md reduced-transparency:bg-ink-900"
    >
      <CircleCheck aria-hidden="true" className="mt-px size-5 shrink-0 text-aqua-300" strokeWidth={1.75} />
      <span className="flex-1">{item.text}</span>
      <button type="button" onClick={() => onDismiss(item.id)} aria-label="Tutup notifikasi" className="-m-1 grid size-8 place-items-center rounded-sm text-white hover:bg-white/10">
        <X aria-hidden="true" className="size-4" />
      </button>
    </div>
  );
}

export function useToast(): (text: string) => void {
  return useContext(ToastContext);
}
