import { Link } from "react-router";

export function LogoMark({ className = "size-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={className}>
      <circle cx="16" cy="16" r="15" className="fill-primary-600" />
      <path
        d="M5 17h5l2-7 3 13 2-6h2l1.5-3 1.5 5 1-2h3"
        fill="none"
        className="stroke-white"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Logo({ to = "/", light }: { to?: string; light?: boolean }) {
  return (
    <Link to={to} className={`inline-flex items-center gap-2.5 no-underline ${light ? "text-white hover:text-white" : "text-ink-900 hover:text-ink-900"}`}>
      <LogoMark />
      <span className="text-xl leading-7 font-extrabold tracking-[-0.4px]">Myoscope</span>
    </Link>
  );
}
