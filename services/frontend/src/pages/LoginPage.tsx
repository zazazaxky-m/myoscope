import { useState, type FormEvent, type ReactNode } from "react";
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from "react-router";
import { Logo } from "../components/layout/Logo";
import { SkipLink } from "../components/layout/SkipLink";
import { Button } from "../components/ui/Button";
import { Alert, Spinner } from "../components/ui/Feedback";
import { TextField } from "../components/ui/Field";
import { PcgIllustration } from "../components/ui/Trace";
import { homePathFor, useAuth } from "../lib/auth";
import { errorMessage } from "../lib/errors";
import type { Role } from "../lib/types";

/** Only same-site paths that belong to the role, so ?next= cannot send users elsewhere. */
export function safeNext(next: string | null, role: Role): string {
  const home = homePathFor(role);
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return home;
  return next === home || next.startsWith(`${home}/`) || next.startsWith(`${home}?`) ? next : home;
}

export function AuthShell({ children, title, subtitle }: { children: ReactNode; title: string; subtitle: string }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(400px,5fr)_7fr]">
      <SkipLink />
      <aside className="chart-grid-dark flex flex-col justify-between gap-10 bg-primary-700 px-10 py-9 text-white max-lg:hidden">
        <Logo light />
        <div className="flex flex-col gap-6">
          <PcgIllustration draw cycles={2} className="h-24 w-full text-aqua-300" />
          <p className="m-0 max-w-[420px] text-[28px] leading-9 font-bold tracking-[-0.015em]">Setiap hasil AI ditinjau oleh dokter.</p>
          <p className="m-0 max-w-[420px] text-primary-100">
            Pasien mengunggah rekaman, AI memberi hasil awal, dan dokter mendengarkan rekamannya sebelum menulis catatan.
          </p>
        </div>
        <p className="m-0 text-sm">
          <Link to="/privasi" className="text-white hover:text-primary-100">
            Kebijakan privasi
          </Link>
        </p>
      </aside>
      <main id="konten" tabIndex={-1} className="flex flex-col px-6 py-6 outline-none max-sm:px-4">
        <div className="lg:hidden">
          <Logo />
        </div>
        <div className="mx-auto flex w-full max-w-[420px] flex-1 flex-col justify-center gap-7 py-10">
          <div className="flex flex-col gap-1.5">
            <h1 className="m-0 text-h1 tracking-[-0.02em] max-sm:text-[26px] max-sm:leading-[34px]">{title}</h1>
            <p className="m-0 text-ink-700">{subtitle}</p>
          </div>
          {children}
        </div>
      </main>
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
    <AuthShell title="Masuk ke Myoscope" subtitle="Untuk pasien, dokter, dan admin.">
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
      <div className="flex flex-col gap-2 text-[15px] text-ink-700">
        <p className="m-0">Lupa kata sandi? Hubungi admin klinik Anda.</p>
        <p className="m-0">
          Belum punya akun? <Link to="/daftar">Daftar sebagai pasien</Link>
        </p>
        <p className="m-0 text-sm text-ink-500">Akun dokter dibuat oleh admin klinik.</p>
      </div>
    </AuthShell>
  );
}
