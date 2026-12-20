import { ChevronDown, CircleAlert } from "lucide-react";
import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";

// Border keeps 3:1 against white (WCAG 1.4.11); focus keeps the global 2px outline.
const CONTROL =
  "w-full rounded-sm border border-border-control bg-surface-card text-[15px] leading-6 text-ink-900 shadow-xs placeholder:text-ink-500 " +
  "transition-[box-shadow,border-color] duration-150 hover:border-ink-700 focus-visible:border-primary-600 focus-visible:outline-offset-1 " +
  "disabled:cursor-not-allowed disabled:bg-surface-page disabled:text-ink-500 " +
  "aria-[invalid=true]:border-danger-600 aria-[invalid=true]:shadow-[0_0_0_3px_var(--color-danger-50)]";

interface FieldShellProps {
  id: string;
  label: string;
  help?: ReactNode;
  error?: string;
  children: ReactNode;
  optional?: boolean;
}

function FieldShell({ id, label, help, error, children, optional }: FieldShellProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm leading-5 font-semibold text-ink-900">
        {label}
        {optional && <span className="font-normal text-ink-500"> (opsional)</span>}
      </label>
      {children}
      {error ? (
        <p id={`${id}-msg`} className="m-0 flex items-start gap-1.5 text-sm leading-5 text-danger-600">
          <CircleAlert aria-hidden="true" className="mt-px size-[18px] shrink-0" strokeWidth={1.75} />
          {error}
        </p>
      ) : help ? (
        <p id={`${id}-msg`} className="m-0 text-sm leading-5 text-ink-500">
          {help}
        </p>
      ) : null}
    </div>
  );
}

type TextFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, "id"> & {
  label: string;
  help?: ReactNode;
  error?: string;
  optional?: boolean;
};

export function TextField({ label, help, error, optional, className, ...input }: TextFieldProps) {
  const id = useId();
  return (
    <FieldShell id={id} label={label} help={help} error={error} optional={optional}>
      <input
        id={id}
        className={`${CONTROL} h-10 px-3 max-sm:h-11 ${className ?? ""}`}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || help ? `${id}-msg` : undefined}
        {...input}
      />
    </FieldShell>
  );
}

type SelectFieldProps = Omit<SelectHTMLAttributes<HTMLSelectElement>, "id"> & {
  label: string;
  help?: ReactNode;
  error?: string;
  optional?: boolean;
  children: ReactNode;
};

export function SelectField({ label, help, error, optional, children, className, ...select }: SelectFieldProps) {
  const id = useId();
  return (
    <FieldShell id={id} label={label} help={help} error={error} optional={optional}>
      <div className="relative">
        <select
          id={id}
          className={`${CONTROL} h-10 cursor-pointer appearance-none pr-9 pl-3 max-sm:h-11 ${className ?? ""}`}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || help ? `${id}-msg` : undefined}
          {...select}
        >
          {children}
        </select>
        <ChevronDown aria-hidden="true" className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-ink-500" strokeWidth={2} />
      </div>
    </FieldShell>
  );
}

type TextareaFieldProps = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "id"> & {
  label: string;
  help?: ReactNode;
  error?: string;
  optional?: boolean;
};

export function TextareaField({ label, help, error, optional, className, ...area }: TextareaFieldProps) {
  const id = useId();
  return (
    <FieldShell id={id} label={label} help={help} error={error} optional={optional}>
      <textarea
        id={id}
        className={`${CONTROL} min-h-28 resize-y px-3 py-2.5 ${className ?? ""}`}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || help ? `${id}-msg` : undefined}
        {...area}
      />
    </FieldShell>
  );
}

type CheckboxProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "id"> & { children: ReactNode; error?: string };

export function Checkbox({ children, error, ...input }: CheckboxProps) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="flex cursor-pointer items-start gap-2.5 text-[15px] leading-[22px] text-ink-900">
        <input
          id={id}
          type="checkbox"
          className="mt-px size-5 shrink-0 accent-primary-600"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-msg` : undefined}
          {...input}
        />
        <span>{children}</span>
      </label>
      {error && (
        <p id={`${id}-msg`} className="m-0 flex items-start gap-1.5 text-sm leading-5 text-danger-600">
          <CircleAlert aria-hidden="true" className="mt-px size-[18px] shrink-0" strokeWidth={1.75} />
          {error}
        </p>
      )}
    </div>
  );
}
