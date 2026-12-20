import { CircleCheck, Lock, Trash2, TriangleAlert } from "lucide-react";
import { PublicPage } from "../components/layout/PublicChrome";
import { ResultBadge, WaveOffIcon } from "../components/ui/Badge";
import { LinkButton } from "../components/ui/Button";
import { Disclaimer } from "../components/ui/Feedback";
import { PcgIllustration } from "../components/ui/Trace";

const STEPS = [
  { title: "Rekam", text: "Tempelkan stetoskop digital di dada selama 20–30 detik, di ruangan yang tenang." },
  { title: "Unggah", text: "Kirim file rekamannya. AI di server memberi hasil awal dalam beberapa detik." },
  { title: "Ditinjau dokter", text: "Dokter mendengarkan rekaman Anda, memeriksa hasil AI, lalu menulis catatan." },
];

export function LandingPage() {
  return (
    <PublicPage>
      <section aria-labelledby="judul" className="mx-auto max-w-content-max px-6 pt-16 pb-10 max-sm:px-4 max-sm:pt-10">
        <div className="grid items-end gap-x-16 gap-y-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
          <h1 id="judul" className="m-0 text-[64px] leading-[68px] font-extrabold tracking-[-0.035em] max-lg:text-[52px] max-lg:leading-[56px] max-sm:text-[38px] max-sm:leading-[44px]">
            Bunyi jantung Anda didengar AI dan ditinjau dokter.
          </h1>
          <div className="flex flex-col gap-6 lg:pb-2">
            <p className="m-0 text-body-lg text-ink-700">
              Rekam suara jantung dengan stetoskop digital dan unggah. Anda mendapat hasil awal dalam hitungan detik, lalu dokter
              mendengarkan rekamannya dan memberi catatan.
            </p>
            <div className="flex flex-wrap gap-3">
              <LinkButton to="/daftar">Daftar sebagai pasien</LinkButton>
              <LinkButton to="/masuk" variant="secondary">
                Masuk
              </LinkButton>
            </div>
          </div>
        </div>
      </section>

      {/* The characteristic thing of this subject: a heart sound on chart paper, S1 and S2. */}
      <figure className="m-0 border-y border-border-subtle">
        <div className="chart-grid">
          <div className="mx-auto max-w-content-max px-6 pt-12 pb-6 max-sm:px-4 max-sm:pt-10">
            <PcgIllustration annotate draw cycles={3} className="h-40 text-primary-600 max-sm:h-28" />
          </div>
        </div>
        <figcaption className="mx-auto max-w-content-max px-6 py-3 text-sm text-ink-500 max-sm:px-4">
          Setiap detak jantung terdengar sebagai dua bunyi: S1 saat katup jantung menutup di awal kontraksi, S2 di akhirnya. AI menilai pola
          bunyi ini.
        </figcaption>
      </figure>

      <section id="cara-kerja" aria-labelledby="cara-kerja-judul" className="mx-auto max-w-content-max scroll-mt-20 px-6 py-16 max-sm:px-4 max-sm:py-12">
        <h2 id="cara-kerja-judul" className="m-0 mb-8 text-h2">
          Cara kerja
        </h2>
        <ol className="m-0 grid list-none gap-8 p-0 md:grid-cols-3 md:gap-0 md:divide-x md:divide-border-subtle">
          {STEPS.map((s, i) => (
            <li key={s.title} className="flex flex-col gap-2 md:px-8 md:first:pl-0 md:last:pr-0">
              <span className="tabular text-[40px] leading-none font-extrabold text-primary-600">{i + 1}</span>
              <h3 className="m-0 mt-2 text-h3">{s.title}</h3>
              <p className="m-0 text-ink-700">{s.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="tahu" className="border-t border-border-subtle bg-surface-card">
        <div className="mx-auto grid max-w-content-max gap-x-16 gap-y-8 px-6 py-16 max-sm:px-4 max-sm:py-12 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]">
          <div className="flex flex-col gap-3 self-start lg:sticky lg:top-24">
            <h2 id="tahu" className="m-0 text-h2">
              Yang perlu Anda tahu
            </h2>
            <p className="m-0 text-ink-700">Apa yang bisa dan tidak bisa dilakukan AI di Myoscope.</p>
          </div>
          <ul className="m-0 flex list-none flex-col divide-y divide-border-subtle p-0">
            <li className="flex items-start gap-4 pb-5">
              <CircleCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary-600" strokeWidth={1.75} />
              <div className="flex flex-col gap-3">
                <p className="m-0">AI mengelompokkan bunyi jantung ke salah satu dari tiga hasil:</p>
                <div className="flex flex-wrap gap-2">
                  <ResultBadge label="normal" />
                  <ResultBadge label="abnormal" />
                  <ResultBadge label="poor_quality" />
                </div>
              </div>
            </li>
            <li className="flex items-start gap-4 py-5">
              <TriangleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-abnormal-fg" strokeWidth={1.75} />
              <p className="m-0">
                <strong>AI tidak mendeteksi serangan jantung</strong> dan tidak menggantikan pemeriksaan dokter. “Tidak normal” berarti bunyi
                jantung terdengar berbeda dari pola normal, bukan diagnosis penyakit tertentu.
              </p>
            </li>
            <li className="flex items-start gap-4 py-5">
              <WaveOffIcon className="mt-0.5 size-5 shrink-0 text-poor-fg" />
              <p className="m-0">Kalau rekaman kurang jelas, AI tidak memaksakan hasil. Anda akan diminta merekam ulang.</p>
            </li>
            <li className="flex items-start gap-4 py-5">
              <Lock aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary-600" strokeWidth={1.75} />
              <p className="m-0">
                Rekaman dan hasil hanya bisa dibuka oleh Anda dan dokter. Data dikelola sesuai UU No. 27/2022 tentang Pelindungan Data
                Pribadi.
              </p>
            </li>
            <li className="flex items-start gap-4 pt-5">
              <Trash2 aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary-600" strokeWidth={1.75} />
              <p className="m-0">Anda bisa menghapus rekaman Anda kapan saja.</p>
            </li>
          </ul>
          <div className="lg:col-start-2">
            <Disclaimer />
          </div>
        </div>
      </section>

      <section id="untuk-dokter" aria-labelledby="dokter" className="scroll-mt-20 bg-primary-700 text-white">
        <div className="chart-grid-dark">
          <div className="mx-auto flex max-w-content-max flex-wrap items-end justify-between gap-8 px-6 py-14 max-sm:px-4 max-sm:py-10">
            <div className="flex max-w-[640px] flex-col gap-3">
              <h2 id="dokter" className="m-0 text-h2">
                Untuk dokter
              </h2>
              <p className="m-0 text-primary-100">
                Dengarkan rekaman pasien, lihat hasil AI lengkap dengan probabilitas per jendela, lalu verifikasi dan beri catatan dari satu
                antrean. Akun dokter dibuat oleh admin klinik.
              </p>
            </div>
            <LinkButton to="/masuk" variant="light">
              Masuk sebagai dokter
            </LinkButton>
          </div>
        </div>
      </section>
    </PublicPage>
  );
}
