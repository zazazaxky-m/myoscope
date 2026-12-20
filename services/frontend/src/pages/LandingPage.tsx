import { CircleCheck, Lock, MessageSquareText, Mic, Play, ShieldCheck, Trash2, TriangleAlert, Upload } from "lucide-react";
import type { ReactNode } from "react";
import { PublicPage } from "../components/layout/PublicChrome";
import { ResultBadge, VerificationBadge, WaveOffIcon } from "../components/ui/Badge";
import { LinkButton } from "../components/ui/Button";
import { Ring } from "../components/ui/Charts";
import { Disclaimer } from "../components/ui/Feedback";
import { Avatar } from "../components/ui/Layout";
import { ProbabilityBars } from "../components/ui/ProbabilityBars";
import { PcgIllustration } from "../components/ui/Trace";

/** Browser-window frame around an illustration of the app. */
function Frame({ path, children, className }: { path: string; children: ReactNode; className?: string }) {
  return (
    <div className={`overflow-hidden rounded-lg border border-border-subtle bg-surface-card shadow-raised ${className ?? ""}`}>
      <div className="flex items-center gap-3 border-b border-border-subtle bg-surface-page px-4 py-2.5">
        <span className="flex gap-1.5" aria-hidden="true">
          <span className="size-2.5 rounded-full bg-border-subtle" />
          <span className="size-2.5 rounded-full bg-border-subtle" />
          <span className="size-2.5 rounded-full bg-border-subtle" />
        </span>
        <span className="mx-auto rounded-sm border border-border-subtle bg-surface-card px-3 py-0.5 text-xs text-ink-500">{path}</span>
        <span className="w-[42px]" aria-hidden="true" />
      </div>
      {children}
    </div>
  );
}

/** Sample result screen. Static illustration with sample data, hidden from screen readers. */
function ProductPreview() {
  return (
    <Frame path="myoscope / hasil pemeriksaan" className="text-left">
      <div aria-hidden="true" className="grid gap-4 p-6 max-sm:p-4 md:grid-cols-[minmax(0,1fr)_260px]">
        <div className="flex min-w-0 flex-col gap-4">
          <div className="flex items-center gap-5 rounded-md border border-normal-border bg-normal-bg p-5 max-sm:flex-col max-sm:items-start">
            <Ring value={0.97} tone="normal" size={88}>
              <span className="tabular block text-lg leading-5 font-bold">97%</span>
              <span className="block text-[10px] font-semibold text-ink-700">keyakinan AI</span>
            </Ring>
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap gap-2">
                <ResultBadge label="normal" />
                <VerificationBadge verified />
              </div>
              <p className="m-0 text-lg leading-6 font-bold">Bunyi jantung Anda terdengar sesuai pola normal.</p>
            </div>
          </div>
          <div className="flex flex-col gap-2 rounded-md border border-border-subtle p-4">
            <div className="flex items-center justify-between text-sm font-semibold">
              Rekaman <span className="tabular text-xs font-normal text-ink-500">00:04 / 00:12</span>
            </div>
            <div className="chart-grid relative h-24 overflow-hidden rounded-sm border border-border-subtle">
              <PcgIllustration cycles={4} className="absolute inset-0 text-primary-600/80" />
              <span className="absolute inset-y-0 left-[33%] w-0.5 bg-ink-900" />
            </div>
            <div className="flex items-center gap-2">
              <span className="grid size-8 place-items-center rounded-full bg-primary-600 text-white">
                <Play className="ml-0.5 size-3.5" fill="currentColor" />
              </span>
              <span className="text-xs text-ink-500">Lebih jelas dengan headphone</span>
            </div>
          </div>
        </div>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2 rounded-md border border-border-subtle p-4">
            <span className="text-sm font-semibold">Catatan dokter</span>
            <div className="flex gap-2.5 rounded-sm bg-primary-50 p-3 text-sm">
              <MessageSquareText className="mt-0.5 size-4 shrink-0 text-primary-600" />
              Bunyi jantung teratur. Lanjutkan kontrol rutin.
            </div>
            <span className="flex items-center gap-2 text-xs text-ink-500">
              <Avatar text="SW" size="sm" /> dr. Sari, 20 Des
            </span>
          </div>
          <div className="flex flex-col gap-3 rounded-md border border-border-subtle p-4">
            <span className="text-sm font-semibold">Keyakinan AI</span>
            <ProbabilityBars compact probabilities={{ normal: 0.97, abnormal: 0.02, poor_quality: 0.01 }} />
          </div>
        </div>
      </div>
    </Frame>
  );
}

function Feature({ icon: Icon, title, text, children }: { icon: typeof Mic; title: string; text: string; children: ReactNode }) {
  return (
    <li className="flex flex-col overflow-hidden rounded-md border border-border-subtle bg-surface-card shadow-xs">
      <div aria-hidden="true" className="flex h-44 items-center justify-center border-b border-border-subtle bg-surface-page p-5">
        {children}
      </div>
      <div className="flex flex-col gap-1.5 p-5">
        <h3 className="m-0 flex items-center gap-2 text-base font-semibold">
          <Icon aria-hidden="true" className="size-[18px] text-primary-600" strokeWidth={2} />
          {title}
        </h3>
        <p className="m-0 text-sm text-ink-700">{text}</p>
      </div>
    </li>
  );
}

const QUEUE = [
  { name: "Siti Aminah", when: "09.41", label: "abnormal", p: "91%" },
  { name: "Agus Pratama", when: "08.58", label: "normal", p: "96%" },
  { name: "Dewi Lestari", when: "08.15", label: "poor_quality", p: "68%" },
  { name: "Rudi Hartono", when: "07.40", label: "normal", p: "88%" },
];

export function LandingPage() {
  return (
    <PublicPage>
      <section aria-labelledby="judul" className="relative isolate overflow-hidden">
        <div aria-hidden="true" className="chart-grid absolute inset-0 -z-10 [mask-image:radial-gradient(70%_60%_at_50%_0%,black,transparent)]" />
        <div className="mx-auto flex max-w-[880px] flex-col items-center gap-6 px-6 pt-20 pb-14 text-center max-sm:px-4 max-sm:pt-12">
          <span className="inline-flex items-center gap-2 rounded-full border border-border-subtle bg-surface-card px-3 py-1 text-[13px] font-semibold text-ink-700 shadow-xs">
            <ShieldCheck aria-hidden="true" className="size-4 text-primary-600" strokeWidth={2} />
            Setiap hasil AI ditinjau dokter
          </span>
          <h1 id="judul" className="m-0 text-[56px] leading-[62px] font-bold tracking-[-0.035em] max-md:text-[44px] max-md:leading-[50px] max-sm:text-[34px] max-sm:leading-[40px]">
            Periksa suara jantung dari rumah, ditinjau oleh dokter.
          </h1>
          <p className="m-0 max-w-[600px] text-lg leading-7 text-ink-700 max-sm:text-base">
            Rekam dengan stetoskop digital dan unggah rekamannya. Anda mendapat hasil awal AI dalam hitungan detik, lalu dokter
            mendengarkan dan memberi catatan.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <LinkButton to="/daftar">Daftar sebagai pasien</LinkButton>
            <LinkButton to="/masuk" variant="secondary">
              Masuk
            </LinkButton>
          </div>
        </div>
        <div className="mx-auto max-w-[1080px] px-6 pb-20 max-sm:px-4 max-sm:pb-12">
          <ProductPreview />
          <p className="m-0 mt-3 text-center text-[13px] text-ink-500">Contoh tampilan hasil untuk pasien. Data di atas hanya contoh.</p>
        </div>
      </section>

      <section id="cara-kerja" aria-labelledby="cara-kerja-judul" className="scroll-mt-20 border-t border-border-subtle bg-surface-page">
        <div className="mx-auto max-w-[1080px] px-6 py-20 max-sm:px-4 max-sm:py-14">
          <div className="mx-auto mb-10 flex max-w-[620px] flex-col items-center gap-3 text-center">
            <h2 id="cara-kerja-judul" className="m-0 text-[36px] leading-[44px] font-bold tracking-[-0.025em] max-sm:text-[28px] max-sm:leading-9">
              Dari rekaman sampai catatan dokter
            </h2>
            <p className="m-0 text-ink-700">Tiga langkah, tanpa harus antre di klinik untuk pemeriksaan awal.</p>
          </div>
          <ol className="m-0 grid list-none gap-5 p-0 md:grid-cols-3">
            <Feature icon={Mic} title="1. Rekam dan unggah" text="Tempelkan stetoskop digital di dada 20–30 detik di ruangan tenang, lalu unggah filenya.">
              <div className="flex w-full max-w-[240px] flex-col items-center gap-2 rounded-md border-2 border-dashed border-border-control bg-surface-card px-4 py-5 text-center">
                <Upload className="size-5 text-primary-600" />
                <span className="text-sm font-semibold">Tarik file rekaman ke sini</span>
                <span className="rounded-sm border border-border-subtle px-2.5 py-1 text-xs font-semibold shadow-xs">Pilih file</span>
              </div>
            </Feature>
            <Feature icon={CircleCheck} title="2. Hasil awal AI" text="AI di server menilai pola bunyi jantung dalam beberapa detik dan menunjukkan seberapa yakin ia.">
              <div className="w-full max-w-[260px] rounded-md border border-border-subtle bg-surface-card p-4">
                <ProbabilityBars compact probabilities={{ normal: 0.06, abnormal: 0.91, poor_quality: 0.03 }} />
              </div>
            </Feature>
            <Feature icon={ShieldCheck} title="3. Ditinjau dokter" text="Dokter mendengarkan rekaman Anda, memeriksa hasil AI, lalu menulis catatan untuk Anda.">
              <div className="flex w-full max-w-[260px] flex-col gap-2 rounded-md border border-border-subtle bg-surface-card p-3">
                <VerificationBadge verified />
                <div className="flex gap-2 rounded-sm bg-primary-50 p-2.5 text-[13px]">
                  <MessageSquareText className="mt-0.5 size-3.5 shrink-0 text-primary-600" />
                  Mohon kontrol ke poli jantung minggu ini.
                </div>
              </div>
            </Feature>
          </ol>
        </div>
      </section>

      <section aria-labelledby="tahu" className="border-t border-border-subtle">
        <div className="mx-auto max-w-[1080px] px-6 py-20 max-sm:px-4 max-sm:py-14">
          <div className="mx-auto mb-10 flex max-w-[620px] flex-col items-center gap-3 text-center">
            <h2 id="tahu" className="m-0 text-[36px] leading-[44px] font-bold tracking-[-0.025em] max-sm:text-[28px] max-sm:leading-9">
              Yang perlu Anda tahu
            </h2>
            <p className="m-0 text-ink-700">Apa yang bisa dan tidak bisa dilakukan AI di Myoscope.</p>
          </div>
          <ul className="m-0 grid list-none gap-4 p-0 md:grid-cols-2">
            <li className="flex flex-col gap-3 rounded-md border border-border-subtle bg-surface-card p-5 shadow-xs">
              <CircleCheck aria-hidden="true" className="size-5 text-primary-600" strokeWidth={2} />
              <p className="m-0 font-semibold">Tiga kemungkinan hasil</p>
              <p className="m-0 text-sm text-ink-700">AI mengelompokkan bunyi jantung menjadi salah satu dari:</p>
              <div className="flex flex-wrap gap-2">
                <ResultBadge label="normal" />
                <ResultBadge label="abnormal" />
                <ResultBadge label="poor_quality" />
              </div>
            </li>
            <li className="flex flex-col gap-3 rounded-md border border-abnormal-border bg-abnormal-bg p-5">
              <TriangleAlert aria-hidden="true" className="size-5 text-abnormal-fg" strokeWidth={2} />
              <p className="m-0 font-semibold text-ink-900">Bukan alat deteksi serangan jantung</p>
              <p className="m-0 text-sm text-ink-900">
                <strong>AI tidak mendeteksi serangan jantung</strong> dan tidak menggantikan pemeriksaan dokter. “Tidak normal” berarti bunyi
                jantung terdengar berbeda dari pola normal, bukan diagnosis penyakit tertentu.
              </p>
            </li>
            <li className="flex flex-col gap-3 rounded-md border border-border-subtle bg-surface-card p-5 shadow-xs">
              <WaveOffIcon className="size-5 text-poor-fg" />
              <p className="m-0 font-semibold">Rekaman kurang jelas? Rekam ulang</p>
              <p className="m-0 text-sm text-ink-700">AI tidak memaksakan hasil. Anda akan diminta merekam ulang di tempat yang lebih tenang.</p>
            </li>
            <li className="flex flex-col gap-3 rounded-md border border-border-subtle bg-surface-card p-5 shadow-xs">
              <span className="flex gap-2 text-primary-600">
                <Lock aria-hidden="true" className="size-5" strokeWidth={2} />
                <Trash2 aria-hidden="true" className="size-5" strokeWidth={2} />
              </span>
              <p className="m-0 font-semibold">Data Anda, kendali Anda</p>
              <p className="m-0 text-sm text-ink-700">
                Rekaman dan hasil hanya bisa dibuka oleh Anda dan dokter, dikelola sesuai UU No. 27/2022 tentang Pelindungan Data Pribadi. Anda
                bisa menghapus rekaman kapan saja.
              </p>
            </li>
          </ul>
          <div className="mt-6">
            <Disclaimer />
          </div>
        </div>
      </section>

      <section id="untuk-dokter" aria-labelledby="dokter" className="scroll-mt-20 border-t border-border-subtle bg-surface-page">
        <div className="mx-auto grid max-w-[1080px] items-center gap-10 px-6 py-20 max-sm:px-4 max-sm:py-14 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <div className="flex flex-col items-start gap-4">
            <h2 id="dokter" className="m-0 text-[36px] leading-[44px] font-bold tracking-[-0.025em] max-sm:text-[28px] max-sm:leading-9">
              Untuk dokter
            </h2>
            <p className="m-0 text-ink-700">
              Satu antrean untuk semua rekaman pasien. Dengarkan rekamannya, lihat hasil AI lengkap dengan probabilitas per jendela, lalu
              verifikasi dan tulis catatan. Akun dokter dibuat oleh admin klinik.
            </p>
            <LinkButton to="/masuk" variant="secondary">
              Masuk sebagai dokter
            </LinkButton>
          </div>
          <Frame path="myoscope / antrean tinjauan">
            <ul aria-hidden="true" className="m-0 list-none divide-y divide-border-subtle p-0">
              {QUEUE.map((r) => (
                <li
                  key={r.name}
                  className={`flex items-center gap-3 px-4 py-3 ${r.label === "abnormal" ? "shadow-[inset_3px_0_0_var(--color-abnormal-bar)]" : ""}`}
                >
                  <Avatar text={r.name.split(" ").map((w) => w[0]).join("")} size="sm" />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm font-semibold">{r.name}</span>
                    <span className="text-xs text-ink-500">Hari ini, {r.when}</span>
                  </span>
                  <ResultBadge label={r.label} />
                  <span className="tabular w-10 text-right text-[13px] font-semibold text-ink-700 max-sm:hidden">{r.p}</span>
                  <span className="rounded-sm border border-border-subtle px-2.5 py-1 text-xs font-semibold shadow-xs max-sm:hidden">Tinjau</span>
                </li>
              ))}
            </ul>
          </Frame>
        </div>
      </section>
    </PublicPage>
  );
}
