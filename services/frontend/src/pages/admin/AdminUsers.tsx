import { CircleCheck, CircleSlash, Plus, Search } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router";
import { Button } from "../../components/ui/Button";
import { Dialog } from "../../components/ui/Dialog";
import { Alert, EmptyState, Spinner } from "../../components/ui/Feedback";
import { Checkbox, SelectField, TextField } from "../../components/ui/Field";
import { Avatar, PageHeader, Pagination } from "../../components/ui/Layout";
import { useToast } from "../../components/ui/Toast";
import { errorMessage, fieldErrors } from "../../lib/errors";
import { formatDate, formatDateTime, initials } from "../../lib/format";
import { useAdminUsers, useDeactivateUser, useSaveUser } from "../../lib/queries";
import type { User } from "../../lib/types";
import { useDebounced } from "../doctor/DoctorPatients";
import { EMPTY_PATIENT, patientPayload, validatePatient, type PatientForm } from "../RegisterPage";

type Kind = "doctors" | "patients";

interface DoctorForm {
  full_name: string;
  email: string;
  password: string;
  phone: string;
  str_number: string;
  specialization: string;
  institution: string;
}

const EMPTY_DOCTOR: DoctorForm = { full_name: "", email: "", password: "", phone: "", str_number: "", specialization: "", institution: "" };

function StatusPill({ active }: { active: boolean }) {
  return active ? (
    <span className="inline-flex h-6 items-center gap-1.5 rounded-full border border-primary-100 bg-primary-50 pr-2.5 pl-2 text-[13px] font-semibold text-primary-700">
      <CircleCheck aria-hidden="true" className="size-3.5" strokeWidth={2} /> Aktif
    </span>
  ) : (
    <span className="inline-flex h-6 items-center gap-1.5 rounded-full border border-border-subtle bg-surface-page pr-2.5 pl-2 text-[13px] font-semibold text-ink-700">
      <CircleSlash aria-hidden="true" className="size-3.5" strokeWidth={2} /> Nonaktif
    </span>
  );
}

function UserDialog({ kind, user, onClose }: { kind: Kind; user: User | null | "new"; onClose: () => void }) {
  const editing = user !== null && user !== "new" ? user : null;
  const save = useSaveUser(kind);
  const toast = useToast();
  const [patient, setPatient] = useState<PatientForm>(() =>
    editing
      ? {
          ...EMPTY_PATIENT,
          full_name: editing.full_name,
          email: editing.email,
          phone: editing.phone ?? "",
          date_of_birth: editing.patient?.date_of_birth ?? "",
          sex: editing.patient?.sex ?? "",
        }
      : EMPTY_PATIENT,
  );
  const [doctor, setDoctor] = useState<DoctorForm>(() =>
    editing
      ? {
          ...EMPTY_DOCTOR,
          full_name: editing.full_name,
          email: editing.email,
          phone: editing.phone ?? "",
          str_number: editing.doctor?.str_number ?? "",
          specialization: editing.doctor?.specialization ?? "",
          institution: editing.doctor?.institution ?? "",
        }
      : EMPTY_DOCTOR,
  );
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const form = kind === "patients" ? patient : doctor;

  const set = (k: string) => (e: { target: { value: string } }) =>
    kind === "patients" ? setPatient((f) => ({ ...f, [k]: e.target.value })) : setDoctor((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const v = validatePatient({ ...EMPTY_PATIENT, ...form, date_of_birth: kind === "patients" ? patient.date_of_birth : "" }, { passwordRequired: !editing });
    if (!editing && kind === "patients" && !consent) v.consent = "Pastikan pasien sudah memberi persetujuan.";
    setErrors(v);
    if (Object.keys(v).length) return;

    let body: Record<string, unknown>;
    if (kind === "patients") {
      const p = patientPayload(patient);
      body = editing
        ? { full_name: p.full_name, phone: patient.phone.trim(), date_of_birth: p.date_of_birth, sex: p.sex, password: patient.password || undefined }
        : { ...p, consents: { health_data_processing: true, research_participation: false } };
    } else {
      const common = {
        full_name: doctor.full_name.trim(),
        str_number: doctor.str_number.trim() || undefined,
        specialization: doctor.specialization.trim() || undefined,
        institution: doctor.institution.trim() || undefined,
      };
      body = editing
        ? { ...common, phone: doctor.phone.trim(), password: doctor.password || undefined }
        : { ...common, email: doctor.email.trim(), password: doctor.password, phone: doctor.phone.trim() || undefined };
    }
    try {
      await save.mutateAsync({ id: editing?.id, body });
      toast(editing ? "Perubahan disimpan." : kind === "doctors" ? "Akun dokter dibuat." : "Akun pasien dibuat.");
      onClose();
    } catch (err) {
      setErrors(fieldErrors(err));
    }
  };

  const noun = kind === "doctors" ? "dokter" : "pasien";
  return (
    <Dialog open title={editing ? `Ubah akun ${noun}` : `Tambah ${noun}`} onClose={onClose} wide>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        {save.isError && <Alert tone="error">{errorMessage(save.error)}</Alert>}
        <TextField label="Nama lengkap" value={form.full_name} onChange={set("full_name")} error={errors.full_name} required />
        <TextField
          label="Email"
          type="email"
          value={form.email}
          onChange={set("email")}
          error={errors.email}
          disabled={Boolean(editing)}
          help={editing ? "Email tidak bisa diubah." : undefined}
          required
        />
        <TextField
          label={editing ? "Kata sandi baru" : "Kata sandi awal"}
          type="password"
          autoComplete="new-password"
          value={form.password}
          onChange={set("password")}
          error={errors.password}
          optional={Boolean(editing)}
          help={editing ? "Kosongkan jika tidak diganti. Mengganti kata sandi mengeluarkan akun dari semua perangkat." : "Minimal 10 karakter. Sampaikan ke pemilik akun lewat jalur aman."}
        />
        <TextField label="Nomor HP" type="tel" value={form.phone} onChange={set("phone")} error={errors.phone} optional />
        {kind === "patients" ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="Tanggal lahir" type="date" value={patient.date_of_birth} onChange={set("date_of_birth")} error={errors.date_of_birth} optional />
            <SelectField label="Jenis kelamin" value={patient.sex} onChange={set("sex")} optional>
              <option value="">Tidak diisi</option>
              <option value="female">Perempuan</option>
              <option value="male">Laki-laki</option>
            </SelectField>
          </div>
        ) : (
          <>
            <TextField label="Nomor STR" value={doctor.str_number} onChange={set("str_number")} error={errors.str_number} optional />
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField label="Spesialisasi" value={doctor.specialization} onChange={set("specialization")} optional />
              <TextField label="Institusi" value={doctor.institution} onChange={set("institution")} optional />
            </div>
          </>
        )}
        {!editing && kind === "patients" && (
          <Checkbox checked={consent} onChange={(e) => setConsent(e.target.checked)} error={errors.consent}>
            Pasien sudah menyetujui pemrosesan data kesehatannya (persetujuan tercatat atas nama pasien).
          </Checkbox>
        )}
        <div className="flex flex-wrap justify-end gap-3">
          <Button variant="secondary" onClick={onClose}>
            Batal
          </Button>
          <Button type="submit" loading={save.isPending} loadingText="Menyimpan…">
            Simpan
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function AdminUsers({ role }: { role: Kind }) {
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get("cari") ?? "");
  const debounced = useDebounced(q.trim());
  const active = params.get("status") ?? "";
  const offset = Number(params.get("dari") ?? 0) || 0;
  const list = useAdminUsers(role, debounced, active, offset);
  const deactivate = useDeactivateUser(role);
  const save = useSaveUser(role);
  const toast = useToast();
  const [editing, setEditing] = useState<User | null | "new">(null);
  const [confirm, setConfirm] = useState<User | null>(null);
  const noun = role === "doctors" ? "dokter" : "pasien";

  const setParam = (k: string, v: string) => {
    const p = new URLSearchParams(params);
    if (v) p.set(k, v);
    else p.delete(k);
    if (k !== "dari") p.delete("dari");
    setParams(p, { replace: true });
  };

  useEffect(() => {
    if ((params.get("cari") ?? "") !== debounced) setParam("cari", debounced);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);

  const doDeactivate = async () => {
    if (!confirm) return;
    try {
      await deactivate.mutateAsync(confirm.id);
      toast(`Akun ${confirm.full_name} dinonaktifkan.`);
      setConfirm(null);
    } catch {
      // shown in the dialog
    }
  };
  const reactivate = async (u: User) => {
    try {
      await save.mutateAsync({ id: u.id, body: { is_active: true } });
      toast(`Akun ${u.full_name} diaktifkan lagi.`);
    } catch (e) {
      toast(errorMessage(e));
    }
  };

  return (
    <>
      <PageHeader
        title={role === "doctors" ? "Dokter" : "Pasien"}
        subtitle={role === "doctors" ? "Akun dokter dibuat oleh admin. Dokter dapat melihat semua pasien." : "Pasien biasanya mendaftar sendiri; admin dapat membuat akun atas nama pasien."}
        actions={
          <Button icon={Plus} onClick={() => setEditing("new")}>
            Tambah {noun}
          </Button>
        }
      />
      <section aria-label={`Daftar ${noun}`} className="flex flex-col overflow-hidden rounded-md border border-border-subtle bg-surface-card shadow-xs">
        <div className="flex flex-wrap items-end gap-3 p-4 pb-3.5">
          <div className="relative w-[340px] max-sm:w-full">
            <TextField label={`Cari ${noun}`} type="search" placeholder="Nama atau email" value={q} onChange={(e) => setQ(e.target.value)} className="pl-10" />
            <Search aria-hidden="true" className="pointer-events-none absolute bottom-[11px] left-3 size-[18px] text-ink-500 max-sm:bottom-[13px]" strokeWidth={1.75} />
          </div>
          <div className="w-[200px] max-sm:w-full">
            <SelectField label="Status" value={active} onChange={(e) => setParam("status", e.target.value)}>
              <option value="">Semua</option>
              <option value="true">Aktif</option>
              <option value="false">Nonaktif</option>
            </SelectField>
          </div>
        </div>
        {list.isPending ? (
          <div className="px-4">
            <Spinner />
          </div>
        ) : list.isError ? (
          <div className="px-4 pb-4">
            <Alert tone="error">{errorMessage(list.error)}</Alert>
          </div>
        ) : list.data.items.length === 0 ? (
          <EmptyState title={`Tidak ada ${noun}`} />
        ) : (
          <>
            <div className="relative overflow-x-auto border-t border-border-subtle">
              <table className="w-full min-w-[760px] border-collapse text-sm">
                <caption className="sr-only">{role === "doctors" ? "Dokter" : "Pasien"}</caption>
                <thead>
                  <tr className="bg-surface-page">
                    <th scope="col" className="border-b border-border-subtle px-4 py-2.5 text-left text-[13px] font-semibold whitespace-nowrap text-ink-500">
                      Nama
                    </th>
                    <th scope="col" className="border-b border-border-subtle px-4 py-2.5 text-left text-[13px] font-semibold whitespace-nowrap text-ink-500">
                      {role === "doctors" ? "STR / spesialisasi" : "Tanggal lahir"}
                    </th>
                    <th scope="col" className="border-b border-border-subtle px-4 py-2.5 text-left text-[13px] font-semibold whitespace-nowrap text-ink-500">
                      Login terakhir
                    </th>
                    <th scope="col" className="border-b border-border-subtle px-4 py-2.5 text-left text-[13px] font-semibold whitespace-nowrap text-ink-500">
                      Status
                    </th>
                    <th scope="col" className="border-b border-border-subtle px-4 py-2.5 text-right text-[13px] font-semibold whitespace-nowrap text-ink-500">
                      <span className="sr-only">Aksi</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {list.data.items.map((u) => (
                    <tr key={u.id} className="border-b border-border-subtle transition-colors last:border-b-0 hover:bg-surface-page">
                      <td className="px-4 py-3">
                        <span className="flex items-center gap-3">
                          <Avatar text={initials(u.full_name)} size="sm" />
                          <span className="flex flex-col">
                            <span className="font-semibold text-ink-900">{u.full_name}</span>
                            <span className="text-[13px] text-ink-500">{u.email}</span>
                          </span>
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {role === "doctors" ? (
                          <>
                            <span className="block">{u.doctor?.str_number ?? "—"}</span>
                            <span className="text-[13px] text-ink-500">{u.doctor?.specialization ?? ""}</span>
                          </>
                        ) : (
                          formatDate(u.patient?.date_of_birth)
                        )}
                      </td>
                      <td className="tabular px-4 py-3 whitespace-nowrap">{u.last_login_at ? formatDateTime(u.last_login_at) : "Belum pernah"}</td>
                      <td className="px-4 py-3">
                        <StatusPill active={u.is_active} />
                      </td>
                      <td className="px-4 py-3">
                        <span className="flex justify-end gap-2">
                          <Button variant="secondary" size="sm" onClick={() => setEditing(u)}>
                            Ubah<span className="sr-only"> {u.full_name}</span>
                          </Button>
                          {u.is_active ? (
                            <Button variant="danger-ghost" size="sm" onClick={() => setConfirm(u)}>
                              Nonaktifkan<span className="sr-only"> {u.full_name}</span>
                            </Button>
                          ) : (
                            <Button variant="ghost" size="sm" onClick={() => void reactivate(u)}>
                              Aktifkan<span className="sr-only"> {u.full_name}</span>
                            </Button>
                          )}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination total={list.data.total} limit={20} offset={offset} onChange={(o) => setParam("dari", o ? String(o) : "")} />
          </>
        )}
      </section>

      {editing && <UserDialog kind={role} user={editing} onClose={() => setEditing(null)} />}
      <Dialog
        open={confirm !== null}
        title={`Nonaktifkan akun ${noun}?`}
        onClose={() => setConfirm(null)}
        actions={
          <>
            <Button variant="secondary" onClick={() => setConfirm(null)}>
              Batal
            </Button>
            <Button variant="danger" loading={deactivate.isPending} loadingText="Memproses…" onClick={() => void doDeactivate()}>
              Nonaktifkan
            </Button>
          </>
        }
      >
        <p className="m-0">
          {confirm?.full_name} tidak bisa masuk lagi dan semua sesinya diakhiri. Data dan rekaman tidak dihapus; akun bisa diaktifkan kembali.
        </p>
        {deactivate.isError && (
          <div className="mt-3">
            <Alert tone="error">{errorMessage(deactivate.error)}</Alert>
          </div>
        )}
      </Dialog>
    </>
  );
}
