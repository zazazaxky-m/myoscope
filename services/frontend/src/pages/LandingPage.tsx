import { ArrowRight, CircleCheck, Lock, Mic, ShieldCheck, Stethoscope, Trash2, TriangleAlert, Upload } from "lucide-react";
import { PublicPage } from "../components/layout/PublicChrome";
import { ResultBadge, VerificationBadge, WaveOffIcon } from "../components/ui/Badge";
import { LinkButton } from "../components/ui/Button";
import { Disclaimer } from "../components/ui/Feedback";
import { Card, HeartTrace } from "../components/ui/Layout";

const SAMPLE_BARS = [18, 30, 80, 26, 14, 60, 22, 12, 16, 34, 86, 24, 12, 58, 20, 10, 18, 32, 78, 28, 12, 62, 24, 12, 16, 30, 84, 22, 14, 56, 20, 12];

function SampleResult() {
  // Illustration only: a static sample, labelled as such.
  return (
    <div className="relative">
      {/* Soft halo behind the card */}
      <div aria-hidden="true" className="absolute -inset-6 -z-10 rounded-[32px] bg-linear-to-br from-aqua-300/45 via-primary-100/40 to-normal-bg/60 blur-2xl" />
      <Card as="aside" strong className="flex flex-col gap-4 rounded-lg" padding="p-6 max-sm:p-4">
        <div className="flex items-center justify-between gap-3">
          <p className="m-0 text-caption tracking-wide text-ink-500 uppercase">Contoh tampilan hasil</p>
          <span className="inline-flex items-center gap-1.5 text-caption text-ink-500">
            <span className="size-2 rounded-full bg-primary-600 shadow-[0_0_8px_var(--color-aqua-300)]" />
            AI + dokter
          </span>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="m-0 font-semibold">Rekaman 20 Des 2026, 09.41</p>
            <p className="m-0 text-sm text-ink-500">12 detik · titik mitral</p>
          </div>
          <ResultBadge label="normal" large />
        </div>
        <div className="rounded-md border border-glass-border bg-white/60 p-3">
          <div className="flex h-14 items-center gap-[3px]" aria-hidden="true">
            {SAMPLE_BARS.map((h, i) => (
              <span
                key={i}
                className={`min-w-0 flex-1 rounded-full ${i < 12 ? "bg-linear-to-t from-primary-700 to-primary-600" : "bg-aqua-300/80"}`}
                style={{ height: `${Math.max(22, h)}%` }}
              />
            ))}
          </div>
          <div className="mt-2 flex justify-between text-caption text-ink-500">
            <span className="tabular">00:04</span>
            <span className="tabular">00:12</span>
          </div>
        </div>
        <div className="flex items-start gap-3 rounded-md bg-primary-50/80 p-4">
          <ShieldCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary-600" strokeWidth={1.75} />
          <div className="flex flex-col gap-1.5">
            <VerificationBadge verified />
            <p className="m-0 text-[15px] text-ink-700">“Bunyi jantung teratur. Lanjutkan kontrol rutin.”</p>
          </div>
        </div>
        <Disclaimer compact />
      </Card>
    </div>
  );
}

export function LandingPage() {
  return (
    <PublicPage>
      <section className="relative overflow-hidden">
        <div aria-hidden="true" className="dot-grid absolute inset-0 -z-10" />
        <HeartTrace animated className="pointer-events-none absolute top-[46%] left-0 -z-10 h-24 w-full text-aqua-300/70 max-lg:hidden" />
        <div className="mx-auto grid max-w-content-max items-center gap-12 px-6 pt-14 pb-20 max-sm:px-4 max-sm:pt-8 max-sm:pb-12 lg:grid-cols-[1.1fr_1fr]">
          <div className="flex flex-col gap-6">
            <p className="glass m-0 inline-flex items-center gap-2 self-start rounded-full py-1.5 pr-3.5 pl-2 text-sm font-semibold text-primary-700">
              <span className="grid size-6 place-items-center rounded-full bg-primary-600 text-white">
                <Stethoscope aria-hidden="true" className="size-3.5" strokeWidth={2} />
              </span>
              Pemeriksaan suara jantung dengan stetoskop digital
            </p>
            <h1 className="m-0 text-display max-sm:text-[36px] max-sm:leading-[44px]">
              Bunyi jantung, <span className="bg-linear-to-r from-primary-700 to-primary-600 bg-clip-text text-transparent">ditinjau bersama dokter.</span>
            </h1>
            <p className="m-0 max-w-[560px] text-body-lg text-ink-700">
              Rekam suara jantung dengan stetoskop digital, unggah, dan dapatkan hasil awal AI dalam hitungan detik. Dokter mendengarkan
              rekaman Anda dan memberi catatan.
            </p>
            <div className="flex flex-wrap gap-3">
              <LinkButton to="/daftar" trailingIcon={ArrowRight}>
                Daftar sebagai pasien
              </LinkButton>
              <LinkButton to="/masuk" variant="secondary">
                Masuk
              </LinkButton>
            </div>
            <ul className="m-0 flex list-none flex-wrap gap-x-5 gap-y-2 p-0 text-sm font-semibold text-ink-700">
              <li className="flex items-center gap-1.5">
                <ShieldCheck aria-hidden="true" className="size-4 text-primary-600" strokeWidth={1.75} /> Ditinjau dokter
              </li>
              <li className="flex items-center gap-1.5">
                <Lock aria-hidden="true" className="size-4 text-primary-600" strokeWidth={1.75} /> Sesuai UU PDP
              </li>
              <li className="flex items-center gap-1.5">
                <Trash2 aria-hidden="true" className="size-4 text-primary-600" strokeWidth={1.75} /> Hapus kapan saja
              </li>
            </ul>
          </div>
          <SampleResult />
        </div>
      </section>

      <section id="cara-kerja" className="mx-auto max-w-content-max scroll-mt-24 px-6 py-14 max-sm:px-4 max-sm:py-10">
        <p className="m-0 mb-2 text-sm font-semibold tracking-wide text-primary-700 uppercase">Tiga langkah</p>
        <h2 className="m-0 mb-8 text-h2">Cara kerja</h2>
        <ol className="m-0 grid list-none gap-4 p-0 md:grid-cols-3">
          {[
            { icon: Mic, title: "Rekam", text: "Tempelkan stetoskop digital di dada selama 10–60 detik di ruangan yang tenang." },
            { icon: Upload, title: "Unggah", text: "Unggah file rekaman. AI di server memberi hasil awal dalam beberapa detik." },
            { icon: ShieldCheck, title: "Ditinjau dokter", text: "Dokter mendengarkan rekaman Anda, memverifikasi hasil AI, dan menulis catatan." },
          ].map((s, i) => (
            <li key={s.title}>
              <Card as="div" className="group relative flex h-full flex-col gap-3 overflow-hidden transition-transform duration-200 hover:-translate-y-0.5">
                <span aria-hidden="true" className="absolute -top-4 -right-1 text-[96px] leading-none font-extrabold text-primary-100/70 select-none">
                  {i + 1}
                </span>
                <span className="relative grid size-11 place-items-center rounded-full bg-linear-to-br from-primary-600 to-primary-700 text-white shadow-glow">
                  <s.icon aria-hidden="true" className="size-[22px]" strokeWidth={1.75} />
                </span>
                <h3 className="relative m-0 text-h3">
                  <span className="sr-only">Langkah {i + 1}: </span>
                  {s.title}
                </h3>
                <p className="relative m-0 text-ink-700">{s.text}</p>
              </Card>
            </li>
          ))}
        </ol>
      </section>

      <section className="mx-auto max-w-content-max px-6 pb-14 max-sm:px-4 max-sm:pb-10">
        <Card className="rounded-lg" padding="p-8 max-sm:p-5">
          <h2 className="m-0 text-h2">Yang perlu Anda tahu</h2>
          <p className="m-0 mt-1 mb-6 text-ink-700">Kami jujur tentang apa yang bisa dan tidak bisa dilakukan AI.</p>
          <ul className="m-0 grid list-none gap-5 p-0 md:grid-cols-2">
            <li className="flex items-start gap-3">
              <CircleCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary-600" strokeWidth={1.75} />
              <span>
                AI mengelompokkan bunyi jantung menjadi <strong>Normal</strong>, <strong>Tidak normal</strong>, atau{" "}
                <strong>Rekaman kurang jelas</strong>.
                <span className="mt-2 flex flex-wrap gap-2">
                  <ResultBadge label="normal" />
                  <ResultBadge label="abnormal" />
                  <ResultBadge label="poor_quality" />
                </span>
              </span>
            </li>
            <li className="flex items-start gap-3">
              <TriangleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-abnormal-fg" strokeWidth={1.75} />
              <span>
                <strong>AI tidak mendeteksi serangan jantung</strong> dan tidak menggantikan pemeriksaan dokter. Hasil “Tidak normal”
                berarti bunyi jantung terdengar berbeda dari pola normal, bukan diagnosis penyakit tertentu.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <Lock aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary-600" strokeWidth={1.75} />
              <span>
                Rekaman dan hasil hanya bisa dibuka oleh Anda dan dokter. Data dikelola sesuai UU No. 27/2022 tentang Pelindungan Data
                Pribadi.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <Trash2 aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary-600" strokeWidth={1.75} />
              <span>Anda bisa menghapus rekaman Anda kapan saja.</span>
            </li>
            <li className="flex items-start gap-3 md:col-span-2">
              <WaveOffIcon className="mt-0.5 size-5 shrink-0 text-poor-fg" />
              <span>Kalau rekaman kurang jelas, AI tidak memaksakan hasil. Anda akan diminta merekam ulang.</span>
            </li>
          </ul>
        </Card>
      </section>

      <section id="untuk-dokter" className="mx-auto max-w-content-max scroll-mt-24 px-6 pb-16 max-sm:px-4 max-sm:pb-10">
        <div className="relative isolate overflow-hidden rounded-lg bg-primary-700 p-10 text-white max-sm:p-6">
          <div aria-hidden="true" className="dot-grid-light absolute inset-0 -z-10" />
          <div aria-hidden="true" className="absolute -top-24 -right-16 -z-10 size-80 rounded-full bg-aqua-300/30 blur-3xl" />
          <div aria-hidden="true" className="absolute -bottom-28 left-1/3 -z-10 size-72 rounded-full bg-primary-600/70 blur-3xl" />
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div className="flex max-w-[720px] flex-col gap-3">
              <h2 className="m-0 text-h2">Untuk dokter</h2>
              <p className="m-0 text-primary-100">
                Dengarkan rekaman pasien, lihat hasil AI lengkap dengan probabilitas per jendela, lalu verifikasi dan beri catatan dari satu
                antrean. Akun dokter dibuat oleh admin.
              </p>
            </div>
            <LinkButton to="/masuk" variant="light" trailingIcon={ArrowRight}>
              Masuk sebagai dokter
            </LinkButton>
          </div>
        </div>
      </section>
    </PublicPage>
  );
}
