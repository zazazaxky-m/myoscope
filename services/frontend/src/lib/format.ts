// Indonesian formatting: "20 Des 2026, 09.41", "12 detik", "91%" / "91,23%".

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${pad(d.getHours())}.${pad(d.getMinutes())}`;
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  if (Number.isNaN(d.getTime())) return "—";
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

export function formatDuration(seconds: number): string {
  const s = Math.round(seconds);
  if (s < 60) return `${s} detik`;
  const m = Math.floor(s / 60);
  const rest = s % 60;
  return rest ? `${m} menit ${rest} detik` : `${m} menit`;
}

/** Clock for the audio player: 00:04. */
export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
}

/**
 * Patients see whole percentages, doctors two decimals with a decimal comma. A model is never shown
 * as fully certain: values that would round to 100% or 0% read ">99%" / "<1%" (">99,99%" / "<0,01%").
 */
export function formatPercent(p: number, decimals = 0): string {
  const step = 10 ** -decimals;
  const value = Math.round(p * 100 * 10 ** decimals) / 10 ** decimals;
  const fmt = (n: number) => n.toFixed(decimals).replace(".", ",");
  if (value >= 100 && p < 1) return `>${fmt(100 - step)}%`;
  if (value <= 0 && p > 0) return `<${fmt(step)}%`;
  return `${fmt(value)}%`;
}

export function formatBytes(n: number): string {
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${(n / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}

export function ageFrom(dateOfBirth: string | null | undefined, now = new Date()): number | null {
  if (!dateOfBirth) return null;
  const d = new Date(`${dateOfBirth}T00:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  let age = now.getFullYear() - d.getFullYear();
  const m = now.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < d.getDate())) age -= 1;
  return age;
}

export function initials(name: string): string {
  const parts = name.replace(/^(dr|drg|prof)\.?\s+/i, "").split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?";
}
