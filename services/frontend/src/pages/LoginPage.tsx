import { ShieldCheck } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from "react-router";
import { Logo } from "../components/layout/Logo";
import { SkipLink } from "../components/layout/SkipLink";
import { Button } from "../components/ui/Button";
import { Alert, Spinner } from "../components/ui/Feedback";
import { TextField } from "../components/ui/Field";
import { homePathFor, useAuth } from "../lib/auth";
import { errorMessage } from "../lib/errors";
import type { Role } from "../lib/types";

/** Only same-site paths that belong to the role, so ?next= cannot send users elsewhere. */
export function safeNext(next: string | null, role: Role): string {
  const home = homePathFor(role);
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return home;
  return next === home || next.startsWith(`${home}/`) || next.startsWith(`${home}?`) ? next : home;
}

export function AuthShell({ children, title, subtitle, footer }: { children: ReactNode; title: string; subtitle: string; footer?: ReactNode }) {
  return (
    <div className="relative isolate flex min-h-dvh flex-col items-center px-4 py-10">
      <SkipLink />
      <div aria-hidden="true" className="chart-grid absolute inset-0 -z-10 [mask-image:radial-gradient(60%_50%_at_50%_0%,black,transparent)]" />
      <header>
        <Logo />
      </header>
      <main id="konten" tabIndex={-1} className="flex w-full max-w-[420px] flex-1 flex-col justify-center gap-5 py-8 outline-none">
        <div className="flex flex-col gap-6 rounded-lg border border-border-subtle bg-surface-card p-8 shadow-raised max-sm:p-5">
          <div className="flex flex-col items-center gap-1.5 text-center">
            <h1 className="m-0 text-2xl leading-8 font-bold tracking-[-0.02em]">{title}</h1>
            <p className="m-0 text-sm text-ink-700">{subtitle}</p>
          </div>
          {children}
        </div>
        {footer && <div className="flex flex-col items-center gap-1.5 text-center text-sm text-ink-700">{footer}</div>}
      </main>
      <footer className="flex items-center gap-1.5 text-[13px] text-ink-500">
        <ShieldCheck aria-hidden="true" className="size-4" strokeWidth={2} />
        Setiap hasil AI ditinjau dokter. <Link to="/privasi">Kebijakan privasi</Link>
      </footer>
    </div>
  );
}

export function LoginPage() {
  const { state, login } = useAuth();
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const flash = location.state as { ended?: string; registered?: boolean } | null;
  const notice =
    flash?.ended === "logout"
      ? "Anda sudah keluar."
      : flash?.ended === "password_changed"
        ? "Kata sandi diganti. Silakan masuk dengan kata sandi baru."
        : flash?.ended === "expired"
          ? "Sesi Anda berakhir. Silakan masuk lagi."
          : flash?.registered
            ? "Akun dibuat. Silakan masuk."
            : null;

  if (state.status === "loading") return <Spinner label="Memuat sesi…" />;
  if (state.status === "authenticated" && !busy) {
    return <Navigate to={safeNext(params.get("next"), state.user.role)} replace />;
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const user = await login(email.trim(), password);
      navigate(safeNext(params.get("next"), user.role), { replace: true });
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <AuthShell
      title="Masuk ke Myoscope"
      subtitle="Untuk pasien, dokter, dan admin."
      footer={
        <>
          <p className="m-0">
            Belum punya akun? <Link to="/daftar">Daftar sebagai pasien</Link>
          </p>
          <p className="m-0 text-[13px] text-ink-500">Akun dokter dibuat oleh admin klinik.</p>
        </>
      }
    >
      {notice && !error && <Alert>{notice}</Alert>}
      {error && <Alert tone="error">{error}</Alert>}
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <TextField label="Email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <TextField
          label="Kata sandi"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <Button type="submit" full loading={busy} loadingText="Memeriksa…" disabled={!email || !password}>
          Masuk
        </Button>
      </form>
      <p className="m-0 text-center text-[13px] text-ink-500">Lupa kata sandi? Hubungi admin klinik Anda.</p>
    </AuthShell>
  );
}
