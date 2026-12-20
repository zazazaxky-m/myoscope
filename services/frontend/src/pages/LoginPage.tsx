import { useState, type FormEvent, type ReactNode } from "react";
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from "react-router";
import { Logo } from "../components/layout/Logo";
import { SkipLink } from "../components/layout/SkipLink";
import { Button } from "../components/ui/Button";
import { Alert, Spinner } from "../components/ui/Feedback";
import { TextField } from "../components/ui/Field";
import { HeartTrace } from "../components/ui/Layout";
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
    <div className="aurora grid min-h-dvh lg:grid-cols-[minmax(380px,5fr)_7fr]">
      <SkipLink />
      <aside className="relative isolate m-3 flex flex-col justify-between gap-10 overflow-hidden rounded-lg bg-primary-700 p-10 text-white max-lg:hidden">
        <div aria-hidden="true" className="dot-grid-light absolute inset-0 -z-10" />
        <div aria-hidden="true" className="absolute -top-32 -left-24 -z-10 size-96 rounded-full bg-aqua-300/30 blur-3xl" />
        <div aria-hidden="true" className="absolute -right-24 -bottom-24 -z-10 size-96 rounded-full bg-primary-600/80 blur-3xl" />
        <Logo light />
        <div className="flex flex-col gap-5">
          <HeartTrace animated className="h-[60px] w-full max-w-[360px] text-aqua-300" />
          <p className="m-0 text-h2">Setiap hasil AI ditinjau oleh dokter.</p>
          <p className="m-0 text-primary-100">Pasien mengunggah rekaman, AI memberi hasil awal, dokter mendengarkan dan memverifikasi.</p>
          <ol className="m-0 mt-2 flex list-none flex-col gap-2 p-0">
            {["Rekam dengan stetoskop digital", "AI menganalisis dalam hitungan detik", "Dokter memverifikasi dan memberi catatan"].map((t, i) => (
              <li key={t} className="flex items-center gap-3 rounded-md border border-white/15 bg-white/10 px-4 py-3 text-[15px] backdrop-blur-md">
                <span className="tabular grid size-7 shrink-0 place-items-center rounded-full bg-white/15 text-sm font-bold">{i + 1}</span>
                {t}
              </li>
            ))}
          </ol>
        </div>
        <p className="m-0 text-sm text-primary-100">
          <Link to="/privasi" className="text-white hover:text-primary-100">
            Kebijakan privasi
          </Link>
        </p>
      </aside>
      <main id="konten" tabIndex={-1} className="flex flex-col px-6 py-6 outline-none max-sm:px-3">
        <div className="lg:hidden">
          <div className="glass inline-flex rounded-full py-2 pr-4 pl-3">
            <Logo />
          </div>
        </div>
        <div className="mx-auto flex w-full max-w-[480px] flex-1 flex-col justify-center py-8">
          <div className="glass-strong flex animate-fade-up flex-col gap-6 rounded-lg p-8 max-sm:p-5">
            <div className="flex flex-col gap-1">
              <h1 className="m-0 text-h1 max-sm:text-[26px] max-sm:leading-[34px]">{title}</h1>
              <p className="m-0 text-ink-700">{subtitle}</p>
            </div>
            {children}
          </div>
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
