import { CONTACT, PublicPage } from "../components/layout/PublicChrome";

// Describes what the software actually does with data. The legal text (controller identity, retention,
// DPO) is the operating organisation's responsibility; see docs/ARCHITECTURE.md (UU PDP).
export function PrivacyPage() {
  return (
    <PublicPage>
      <article className="mx-auto flex max-w-[760px] flex-col gap-6 px-6 py-12 max-sm:px-4 max-sm:py-8">
        <header className="flex flex-col gap-2">
          <h1 className="m-0 text-h1">Kebijakan privasi</h1>
          <p className="m-0 text-ink-700">Ringkasan cara Myoscope memproses data Anda, sesuai UU No. 27 Tahun 2022 tentang Pelindungan Data Pribadi.</p>
        </header>
        <section className="flex flex-col gap-2">
          <h2 className="m-0 text-h3">Data yang kami simpan</h2>
          <ul className="m-0 flex flex-col gap-1 pl-5 text-ink-700">
            <li>Data akun: nama, email, nomor HP, tanggal lahir, dan jenis kelamin (yang Anda isi).</li>
            <li>Rekaman suara jantung yang Anda unggah, beserta hasil analisis AI.</li>
            <li>Penilaian dan catatan dokter atas rekaman Anda.</li>
            <li>Catatan akses: siapa yang membuka atau mengubah rekaman, dan kapan.</li>
          </ul>
        </section>
        <section className="flex flex-col gap-2">
          <h2 className="m-0 text-h3">Untuk apa data dipakai</h2>
          <p className="m-0 text-ink-700">
            Untuk menganalisis rekaman dengan AI dan agar dokter dapat meninjau hasilnya. Rekaman dipakai untuk riset pengembangan model
            hanya jika Anda menyetujuinya, dan tanpa identitas.
          </p>
        </section>
        <section className="flex flex-col gap-2">
          <h2 className="m-0 text-h3">Siapa yang bisa melihat</h2>
          <p className="m-0 text-ink-700">
            Anda dan dokter di layanan ini. Admin mengelola akun dan dapat melihat rekaman untuk keperluan operasional. Setiap akses ke
            rekaman tercatat. Rekaman diputar lewat tautan sementara yang kedaluwarsa dalam beberapa menit.
          </p>
        </section>
        <section className="flex flex-col gap-2">
          <h2 className="m-0 text-h3">Batasan AI</h2>
          <p className="m-0 text-ink-700">
            Hasil AI adalah alat bantu, bukan diagnosis medis. AI tidak mendeteksi serangan jantung. Konsultasikan hasil dengan dokter.
          </p>
        </section>
        <section className="flex flex-col gap-2">
          <h2 className="m-0 text-h3">Hak Anda</h2>
          <p className="m-0 text-ink-700">
            Anda dapat melihat dan memperbarui data akun di halaman Akun, menghapus rekaman kapan saja, dan meminta penghapusan akun atau
            penarikan persetujuan kepada pengelola layanan{CONTACT ? (
              <>
                {" "}
                melalui <a href={`mailto:${CONTACT}`}>{CONTACT}</a>
              </>
            ) : (
              " (admin klinik Anda)"
            )}
            .
          </p>
        </section>
      </article>
    </PublicPage>
  );
}
