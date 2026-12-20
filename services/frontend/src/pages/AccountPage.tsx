import { useState, type FormEvent } from "react";
import { Button } from "../components/ui/Button";
import { Alert } from "../components/ui/Feedback";
import { SelectField, TextField } from "../components/ui/Field";
import { Card, PageHeader } from "../components/ui/Layout";
import { useToast } from "../components/ui/Toast";
import { api } from "../lib/api";
import { useAuth, useUser } from "../lib/auth";
import { errorMessage, fieldErrors } from "../lib/errors";
import { formatDate, formatDateTime } from "../lib/format";
import type { User } from "../lib/types";

const ROLE_TEXT = { admin: "Admin", doctor: "Dokter", patient: "Pasien" } as const;
const PURPOSE: Record<string, string> = {
  health_data_processing: "Pemrosesan data kesehatan",
  research_participation: "Rekaman dipakai untuk riset (tanpa identitas)",
};

function ProfileForm({ user }: { user: User }) {
  const { setUser } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState({
    full_name: user.full_name,
    phone: user.phone ?? "",
    date_of_birth: user.patient?.date_of_birth ?? "",
    sex: user.patient?.sex ?? "",
    specialization: user.doctor?.specialization ?? "",
    institution: user.doctor?.institution ?? "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const v: Record<string, string> = {};
    if (!form.full_name.trim()) v.full_name = "Nama wajib diisi.";
    if (form.phone && !/^\+?[0-9][0-9 ()-]{5,19}$/.test(form.phone.trim())) v.phone = "Gunakan format nomor seperti +6281234567890.";
    setErrors(v);
    setError(null);
    if (Object.keys(v).length) return;
    const body: Record<string, unknown> = { full_name: form.full_name.trim(), phone: form.phone.trim() };
    if (user.role === "patient") {
      if (form.date_of_birth) body.date_of_birth = form.date_of_birth;
      if (form.sex) body.sex = form.sex;
    }
    if (user.role === "doctor") {
      body.specialization = form.specialization.trim();
      body.institution = form.institution.trim();
    }
    setBusy(true);
    try {
      const updated = await api<User>("/api/v1/auth/me", { method: "PATCH", json: body });
      setUser(updated);
      toast("Profil disimpan.");
    } catch (err) {
      setErrors(fieldErrors(err));
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <h2 className="m-0 text-h3">Profil</h2>
      {error && <Alert tone="error">{error}</Alert>}
      <TextField label="Nama lengkap" autoComplete="name" value={form.full_name} onChange={set("full_name")} error={errors.full_name} required />
      <TextField label="Email" type="email" value={user.email} disabled help="Email tidak bisa diubah. Hubungi admin bila perlu." />
      <TextField label="Nomor HP" type="tel" autoComplete="tel" value={form.phone} onChange={set("phone")} error={errors.phone} optional />
      {user.role === "patient" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Tanggal lahir" type="date" autoComplete="bday" value={form.date_of_birth} onChange={set("date_of_birth")} error={errors.date_of_birth} optional />
          <SelectField label="Jenis kelamin" value={form.sex} onChange={set("sex")} optional>
            <option value="">Tidak diisi</option>
            <option value="female">Perempuan</option>
            <option value="male">Laki-laki</option>
          </SelectField>
        </div>
      )}
      {user.role === "doctor" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Spesialisasi" value={form.specialization} onChange={set("specialization")} optional />
          <TextField label="Institusi" value={form.institution} onChange={set("institution")} optional />
        </div>
      )}
      <div>
        <Button type="submit" loading={busy} loadingText="Menyimpan…">
          Simpan profil
        </Button>
      </div>
    </form>
  );
}

function PasswordForm({ user }: { user: User }) {
  const { logout } = useAuth();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const v: Record<string, string> = {};
    if (!current) v.current_password = "Isi kata sandi saat ini.";
    if (next.length < 10) v.new_password = "Minimal 10 karakter.";
    else if (next.toLowerCase().includes(user.email.split("@")[0]?.toLowerCase() ?? "\u0000")) v.new_password = "Kata sandi tidak boleh memuat alamat email.";
    if (confirm !== next) v.confirm = "Kata sandi tidak sama.";
    setErrors(v);
    setError(null);
    if (Object.keys(v).length) return;
    setBusy(true);
    try {
      await api<User>("/api/v1/auth/me", { method: "PATCH", json: { current_password: current, new_password: next } });
      // The server ends every session of this account; sign in again with the new password.
      await logout("password_changed");
    } catch (err) {
      const f = fieldErrors(err);
      setErrors(f);
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <h2 className="m-0 text-h3">Ganti kata sandi</h2>
      {error && <Alert tone="error">{error}</Alert>}
      <TextField label="Kata sandi saat ini" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} error={errors.current_password} />
      <TextField
        label="Kata sandi baru"
        type="password"
        autoComplete="new-password"
        value={next}
        onChange={(e) => setNext(e.target.value)}
        error={errors.new_password}
        help="Minimal 10 karakter, tidak mudah ditebak, dan tidak memuat alamat email."
      />
      <TextField label="Ulangi kata sandi baru" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} error={errors.confirm} />
      <p className="m-0 text-sm text-ink-500">Setelah diganti, Anda keluar dari semua perangkat dan perlu masuk lagi.</p>
      <div>
        <Button type="submit" variant="secondary" loading={busy} loadingText="Menyimpan…">
          Ganti kata sandi
        </Button>
      </div>
    </form>
  );
}

export function AccountPage() {
  const user = useUser();
  return (
    <>
      <PageHeader title="Akun" subtitle={`${ROLE_TEXT[user.role]}, terdaftar sejak ${formatDate(user.created_at)}.`} />
      <div className="grid items-start gap-6 lg:grid-cols-2 max-sm:gap-4">
        <Card>
          <ProfileForm user={user} />
        </Card>
        <div className="flex flex-col gap-6 max-sm:gap-4">
          <Card>
            <PasswordForm user={user} />
          </Card>
          {user.role === "patient" && user.consents && (
            <Card className="flex flex-col gap-3">
              <h2 className="m-0 text-h3">Persetujuan</h2>
              <ul className="m-0 flex list-none flex-col gap-2 p-0 text-[15px]">
                {user.consents.map((c) => (
                  <li key={`${c.purpose}-${c.granted_at}`} className="flex flex-col">
                    <span className="font-semibold">{PURPOSE[c.purpose] ?? c.purpose}</span>
                    <span className="text-sm text-ink-500">
                      {c.withdrawn_at ? `Ditarik ${formatDateTime(c.withdrawn_at)}` : `Diberikan ${formatDateTime(c.granted_at)}`}, kebijakan versi {c.policy_version}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="m-0 text-sm text-ink-500">Untuk menarik persetujuan atau menghapus akun, hubungi pengelola layanan (admin klinik).</p>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
