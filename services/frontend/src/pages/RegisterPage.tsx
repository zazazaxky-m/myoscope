import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router";
import { Button } from "../components/ui/Button";
import { Alert, Spinner } from "../components/ui/Feedback";
import { Checkbox, SelectField, TextField } from "../components/ui/Field";
import { api } from "../lib/api";
import { homePathFor, useAuth } from "../lib/auth";
import { errorMessage, fieldErrors } from "../lib/errors";
import type { User } from "../lib/types";
import { AuthShell } from "./LoginPage";

export interface PatientForm {
  full_name: string;
  email: string;
  password: string;
  phone: string;
  date_of_birth: string;
  sex: string;
}

export const EMPTY_PATIENT: PatientForm = { full_name: "", email: "", password: "", phone: "", date_of_birth: "", sex: "" };

/** Client checks that mirror the server's rules, for instant feedback. The server stays the authority. */
export function validatePatient(f: PatientForm, opts: { passwordRequired: boolean }): Record<string, string> {
  const e: Record<string, string> = {};
  if (!f.full_name.trim()) e.full_name = "Nama wajib diisi.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) e.email = "Masukkan alamat email yang valid.";
  if (opts.passwordRequired || f.password) {
    if (f.password.length < 10) e.password = "Minimal 10 karakter.";
    else {
      const local = f.email.split("@")[0]?.toLowerCase() ?? "";
      if (local.length >= 3 && f.password.toLowerCase().includes(local)) e.password = "Kata sandi tidak boleh memuat alamat email.";
    }
  }
  if (f.phone && !/^\+?[0-9][0-9 ()-]{5,19}$/.test(f.phone.trim())) e.phone = "Gunakan format nomor seperti +6281234567890.";
  if (f.date_of_birth && new Date(f.date_of_birth) > new Date()) e.date_of_birth = "Tanggal lahir tidak boleh di masa depan.";
  return e;
}

export function patientPayload(f: PatientForm): Record<string, unknown> {
  return {
    full_name: f.full_name.trim(),
    email: f.email.trim(),
    password: f.password,
    phone: f.phone.trim() || undefined,
    date_of_birth: f.date_of_birth || undefined,
    sex: f.sex || undefined,
  };
}

export function RegisterPage() {
  const { state, login } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState<PatientForm>(EMPTY_PATIENT);
  const [consent, setConsent] = useState(false);
  const [research, setResearch] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (state.status === "loading") return <Spinner label="Memuat sesi…" />;
  if (state.status === "authenticated" && !busy) return <Navigate to={homePathFor(state.user.role)} replace />;

  const set = (k: keyof PatientForm) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const v = validatePatient(form, { passwordRequired: true });
    if (!consent) v.consent = "Persetujuan ini wajib untuk memakai Myoscope.";
    setErrors(v);
    if (Object.keys(v).length) {
      setError("Periksa kembali isian yang ditandai.");
      return;
    }
    setBusy(true);
    try {
      await api<User>("/api/v1/auth/register", {
        json: { ...patientPayload(form), consents: { health_data_processing: true, research_participation: research } },
        auth: false,
      });
    } catch (err) {
      setErrors(fieldErrors(err));
      setError(errorMessage(err));
      setBusy(false);
      return;
    }
    try {
      await login(form.email.trim(), form.password);
      navigate("/pasien", { replace: true });
    } catch {
      navigate("/masuk", { replace: true, state: { registered: true } });
    }
  };

  return (
    <AuthShell
      title="Daftar sebagai pasien"
      subtitle="Untuk mengunggah rekaman dan melihat hasilnya."
      footer={
        <p className="m-0">
          Sudah punya akun? <Link to="/masuk">Masuk</Link>
        </p>
      }
    >
      {error && <Alert tone="error">{error}</Alert>}
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <TextField label="Nama lengkap" autoComplete="name" required value={form.full_name} onChange={set("full_name")} error={errors.full_name} />
        <TextField label="Email" type="email" autoComplete="email" required value={form.email} onChange={set("email")} error={errors.email} />
        <TextField
          label="Kata sandi"
          type="password"
          autoComplete="new-password"
          required
          value={form.password}
          onChange={set("password")}
          error={errors.password}
          help="Minimal 10 karakter, tidak mudah ditebak, dan tidak memuat alamat email."
        />
        <TextField
          label="Nomor HP"
          type="tel"
          autoComplete="tel"
          optional
          value={form.phone}
          onChange={set("phone")}
          error={errors.phone}
          help="Contoh: +6281234567890"
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Tanggal lahir" type="date" autoComplete="bday" optional value={form.date_of_birth} onChange={set("date_of_birth")} error={errors.date_of_birth} />
          <SelectField label="Jenis kelamin" optional value={form.sex} onChange={set("sex")}>
            <option value="">Tidak diisi</option>
            <option value="female">Perempuan</option>
            <option value="male">Laki-laki</option>
          </SelectField>
        </div>
        <fieldset className="m-0 flex flex-col gap-3 rounded-md border border-border-subtle bg-surface-page p-4">
          <legend className="px-1 text-label text-ink-700">Persetujuan</legend>
          <Checkbox checked={consent} onChange={(e) => setConsent(e.target.checked)} error={errors.consent}>
            Saya menyetujui pemrosesan data kesehatan saya (rekaman suara jantung dan hasil analisis) oleh Myoscope dan dokter, sesuai{" "}
            <Link to="/privasi" target="_blank">
              kebijakan privasi
            </Link>
            . <span className="text-ink-500">(wajib)</span>
          </Checkbox>
          <Checkbox checked={research} onChange={(e) => setResearch(e.target.checked)}>
            Rekaman saya boleh dipakai untuk riset pengembangan model, tanpa identitas. <span className="text-ink-500">(opsional)</span>
          </Checkbox>
        </fieldset>
        <Button type="submit" full loading={busy} loadingText="Membuat akun…">
          Buat akun
        </Button>
      </form>
    </AuthShell>
  );
}
