import { ApiError } from "./api";

// Indonesian messages for the API's stable error codes. Never show the server's `detail`
// (English, for developers) to users.
const MESSAGES: Record<string, string> = {
  invalid_credentials: "Email atau kata sandi salah. Setelah 5 kali gagal, akun dikunci sementara selama 15 menit.",
  email_taken: "Email ini sudah terdaftar. Silakan masuk.",
  str_number_taken: "Nomor STR ini sudah terdaftar.",
  consent_required: "Anda perlu menyetujui pemrosesan data kesehatan untuk memakai Myoscope.",
  current_password_invalid: "Kata sandi saat ini salah.",
  refresh_token_invalid: "Sesi Anda berakhir. Silakan masuk lagi.",
  unauthorized: "Sesi Anda berakhir. Silakan masuk lagi.",
  forbidden: "Anda tidak memiliki akses ke halaman ini.",
  not_found: "Data tidak ditemukan atau sudah dihapus.",
  validation_error: "Periksa kembali isian yang ditandai.",
  malformed_request: "Permintaan tidak valid. Muat ulang halaman lalu coba lagi.",
  audio_empty: "File kosong. Pilih file rekaman lain.",
  audio_not_decodable: "File ini bukan rekaman suara yang bisa dibaca, atau file rusak.",
  audio_too_short: "Rekaman terlalu pendek. Rekam minimal 3 detik, lalu unggah lagi.",
  audio_too_long: "Rekaman terlalu panjang. Maksimal 120 detik.",
  audio_unsupported: "Format rekaman ini tidak didukung.",
  file_too_large: "File terlalu besar. Maksimal 20 MB.",
  patient_not_found: "Pasien tidak ditemukan.",
  storage_unavailable: "Penyimpanan sedang tidak tersedia. Coba lagi beberapa saat lagi.",
  auth_unavailable: "Layanan akun sedang tidak tersedia. Coba lagi beberapa saat lagi.",
  ml_unavailable: "Layanan AI sedang tidak tersedia.",
  no_prediction: "Belum ada hasil AI untuk diverifikasi.",
  prediction_in_progress: "Analisis untuk rekaman ini masih berjalan.",
  rate_limited: "Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.",
  network_error: "Tidak dapat terhubung ke server. Periksa koneksi internet Anda.",
  server_error: "Terjadi kesalahan di server. Coba lagi beberapa saat lagi.",
};

/** Field-level messages, keyed by the API's snake_case field name. */
const FIELD_HINTS: Record<string, string> = {
  password: "Minimal 10 karakter, tidak mudah ditebak, dan tidak memuat alamat email.",
  new_password: "Minimal 10 karakter, tidak mudah ditebak, dan tidak memuat alamat email.",
  email: "Masukkan alamat email yang valid.",
  phone: "Gunakan format nomor seperti +6281234567890.",
  full_name: "Nama wajib diisi.",
  date_of_birth: "Tanggal lahir tidak valid.",
  patient_id: "Pilih pasien.",
};

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return MESSAGES[error.code] ?? "Terjadi kesalahan. Coba lagi.";
  }
  return "Terjadi kesalahan. Coba lagi.";
}

/** Map server field errors to { field: message } for forms. */
export function fieldErrors(error: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (error instanceof ApiError) {
    for (const e of error.errors) {
      const key = e.field.split(".").pop() ?? e.field;
      out[key] = FIELD_HINTS[key] ?? "Isian tidak valid.";
    }
  }
  return out;
}
