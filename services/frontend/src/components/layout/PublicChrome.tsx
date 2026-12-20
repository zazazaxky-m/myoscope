import type { ReactNode } from "react";
import { Link, ScrollRestoration } from "react-router";
import { homePathFor, useAuth } from "../../lib/auth";
import { LinkButton } from "../ui/Button";
import { Logo } from "./Logo";
import { SkipLink } from "./SkipLink";

export const CONTACT = (import.meta.env.VITE_PRIVACY_CONTACT as string | undefined)?.trim() || "";

export function PublicHeader({ links = true }: { links?: boolean }) {
  const { state } = useAuth();
  return (
    <header className="sticky top-0 z-40 px-4 pt-3 max-sm:px-3 max-sm:pt-2">
      <div className="glass mx-auto flex h-16 max-w-content-max items-center justify-between gap-3 rounded-full pr-2 pl-5 max-sm:h-14 max-sm:pl-4">
        <Logo />
        {links && (
          <nav aria-label="Menu utama" className="flex items-center gap-1 max-md:hidden">
            <a href="/#cara-kerja" className="rounded-full px-4 py-2 text-[15px] font-semibold text-ink-700 no-underline transition-colors hover:bg-white/70 hover:text-ink-900">
              Cara kerja
            </a>
            <Link to="/privasi" className="rounded-full px-4 py-2 text-[15px] font-semibold text-ink-700 no-underline transition-colors hover:bg-white/70 hover:text-ink-900">
              Privasi
            </Link>
            <a href="/#untuk-dokter" className="rounded-full px-4 py-2 text-[15px] font-semibold text-ink-700 no-underline transition-colors hover:bg-white/70 hover:text-ink-900">
              Untuk dokter
            </a>
          </nav>
        )}
        <div className="flex items-center gap-2">
          {state.status === "authenticated" ? (
            <LinkButton to={homePathFor(state.user.role)} size="sm">
              Buka Myoscope
            </LinkButton>
          ) : (
            <>
              <LinkButton to="/masuk" variant="ghost" size="sm">
                Masuk
              </LinkButton>
              <LinkButton to="/daftar" size="sm">
                Daftar
              </LinkButton>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

export function PublicFooter() {
  return (
    <footer className="border-t border-glass-border bg-white/50 backdrop-blur-sm">
      <div className="mx-auto flex max-w-content-max flex-wrap items-center justify-between gap-3 px-6 py-6 text-sm text-ink-700 max-sm:px-4">
        <Logo />
        <p className="m-0">
          © {new Date().getFullYear()} Myoscope · <Link to="/privasi">Kebijakan privasi</Link>
          {CONTACT && (
            <>
              {" "}
              · Kontak: <a href={`mailto:${CONTACT}`}>{CONTACT}</a>
            </>
          )}
        </p>
      </div>
    </footer>
  );
}

export function PublicPage({ children, links }: { children: ReactNode; links?: boolean }) {
  return (
    <div className="aurora flex min-h-dvh flex-col">
      <SkipLink />
      <ScrollRestoration />
      <PublicHeader links={links} />
      <main id="konten" tabIndex={-1} className="flex-1 outline-none">
        {children}
      </main>
      <PublicFooter />
    </div>
  );
}
