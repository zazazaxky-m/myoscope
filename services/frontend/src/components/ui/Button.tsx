import type { LucideIcon } from "lucide-react";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Link } from "react-router";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "danger-ghost" | "light";

const VARIANTS: Record<ButtonVariant, string> = {
  primary:
    "bg-primary-600 text-white border-primary-700 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_1px_2px_rgba(16,42,46,0.18)] hover:bg-primary-700 hover:text-white",
  secondary: "bg-surface-card text-ink-900 border-border-subtle shadow-xs hover:bg-surface-page hover:text-ink-900",
  ghost: "bg-transparent text-ink-700 border-transparent hover:bg-surface-sunken/70 hover:text-ink-900",
  danger: "bg-danger-600 text-white border-danger-600 shadow-xs hover:text-white hover:brightness-95",
  "danger-ghost": "bg-transparent text-danger-600 border-transparent hover:bg-danger-50 hover:text-danger-600",
  light: "bg-white text-primary-700 border-white shadow-xs hover:bg-primary-50 hover:text-primary-700",
};

export function buttonClass(variant: ButtonVariant = "primary", size: "md" | "sm" = "md", full = false, iconOnly = false): string {
  return [
    "inline-flex items-center justify-center gap-2 rounded-sm border font-semibold no-underline whitespace-nowrap",
    "transition-[background-color,color,filter] duration-150 disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:cursor-not-allowed aria-disabled:opacity-50",
    size === "md" ? "h-10 text-sm leading-5 max-sm:h-11" : "h-8 text-[13px] leading-4",
    iconOnly ? (size === "md" ? "w-10 max-sm:w-11" : "w-8") : size === "md" ? "px-4" : "px-3",
    full ? "w-full" : "",
    VARIANTS[variant],
  ].join(" ");
}

interface CommonProps {
  variant?: ButtonVariant;
  size?: "md" | "sm";
  icon?: LucideIcon;
  full?: boolean;
  children?: ReactNode;
  /** Icon-only buttons need a label for screen readers. */
  label?: string;
  /** Icon after the text (arrows). */
  trailingIcon?: LucideIcon;
}

type ButtonProps = CommonProps &
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> & {
    loading?: boolean;
    loadingText?: string;
  };

export function Button({
  variant = "primary",
  size = "md",
  icon: Icon,
  trailingIcon: Trailing,
  full,
  children,
  label,
  loading,
  loadingText,
  className,
  type = "button",
  disabled,
  ...rest
}: ButtonProps) {
  const iconOnly = !children && Boolean(Icon);
  return (
    <button
      type={type}
      className={`${buttonClass(variant, size, full, iconOnly)} ${className ?? ""}`}
      aria-label={label}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {Icon && <Icon aria-hidden="true" className={size === "md" ? "size-[18px]" : "size-4"} strokeWidth={1.75} />}
      {loading && loadingText ? loadingText : children}
      {Trailing && <Trailing aria-hidden="true" className={size === "md" ? "size-[18px]" : "size-4"} strokeWidth={1.75} />}
    </button>
  );
}

type LinkButtonProps = CommonProps & { to: string; className?: string };

export function LinkButton({ variant = "primary", size = "md", icon: Icon, trailingIcon: Trailing, full, children, label, to, className }: LinkButtonProps) {
  const iconOnly = !children && Boolean(Icon);
  const iconCls = size === "md" ? "size-[18px]" : "size-4";
  return (
    <Link to={to} className={`group ${buttonClass(variant, size, full, iconOnly)} ${className ?? ""}`} aria-label={label}>
      {Icon && <Icon aria-hidden="true" className={iconCls} strokeWidth={1.75} />}
      {children}
      {Trailing && <Trailing aria-hidden="true" className={iconCls} strokeWidth={1.75} />}
    </Link>
  );
}
