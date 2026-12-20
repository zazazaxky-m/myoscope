import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { expectNoAxeViolations, makeDetection, makeUser, mockFetch, renderApp, session } from "../../test/utils";

afterEach(() => vi.unstubAllGlobals());

const patient = makeUser("patient");

function common(d = makeDetection()) {
  return [
    ({ url }: { url: URL }) =>
      url.pathname.startsWith("/myoscope-audio/") ? new Response(new Uint8Array(64), { status: 200, headers: { "Content-Type": "audio/wav" } }) : undefined,
    ({ url }: { url: URL }) => (url.pathname === `/api/v1/auth/patients/${patient.id}` ? patient : undefined),
    ({ url }: { url: URL }) => (url.pathname === "/api/v1/auth/patients" ? { items: [patient], total: 1, limit: 100, offset: 0 } : undefined),
    ({ url }: { url: URL }) => (url.pathname === `/api/v1/detections/${d.id}/predictions` ? [d.prediction] : undefined),
    ({ url }: { url: URL }) => (url.pathname === `/api/v1/detections/${d.id}/verifications` ? [] : undefined),
    ({ url }: { url: URL }) => (url.pathname === "/api/v1/labels" ? [{ code: "normal" }, { code: "abnormal" }, { code: "poor_quality" }] : undefined),
    ({ url }: { url: URL }) => (url.pathname === "/api/v1/detections/stats" ? { total: 7, by_label: {}, normal: 0, abnormal: 0, verified: 2, unverified: 5, pending: 1, failed: 0, latest: null } : undefined),
    ({ url }: { url: URL }) => (url.pathname === "/api/v1/detections" ? { items: [d], total: 1, limit: 20, offset: 0 } : undefined),
  ];
}

describe("doctor queue", () => {
  it("defaults to unverified recordings and shows patient names and AI confidence", async () => {
    const { calls } = mockFetch([session(makeUser("doctor")), ...common()]);
    const { container } = renderApp("/dokter");
    const table = await screen.findByRole("table");
    const row = (await within(table).findByText("Budi Santoso")).closest("tr")!;
    expect(within(row).getByText("Tidak normal")).toBeInTheDocument();
    expect(within(row).getByText("91%")).toBeInTheDocument();
    expect(within(row).getByText("Belum ditinjau")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Belum ditinjau, 5 rekaman" })).toHaveAttribute("aria-pressed", "true");
    // An abnormal result is waiting: the queue offers to show those first.
    expect(screen.getByRole("status")).toHaveTextContent("1 rekaman dengan hasil AI tidak normal belum ditinjau.");
    expect(calls.some((c) => c.url.startsWith("/api/v1/detections?") && c.url.includes("verification_status=unverified"))).toBe(true);
    await expectNoAxeViolations(container);

    // Phones get the same rows as cards.
    const cards = screen.getAllByRole("link", { name: /Budi Santoso/ });
    expect(cards[0]).toHaveTextContent("Tidak normal");
    await userEvent.click(screen.getByRole("button", { name: "Semua, 7 rekaman" }));
    await waitFor(() => expect(calls.some((c) => c.url === "/api/v1/detections?limit=20&offset=0")).toBe(true));
  });
});

describe("doctor review", () => {
  it("shows the full AI result with model info and saves a verification with the doctor's label and note", async () => {
    const d = makeDetection();
    const { calls } = mockFetch([
      session(makeUser("doctor")),
      ({ method, url, body }) =>
        method === "PATCH" && url.pathname === `/api/v1/detections/${d.id}`
          ? { ...d, verification: { status: "verified", verification_id: "v1", verified_by: "x", verified_at: "2026-12-20T07:00:00Z", doctor_label: (body as { doctor_label: string }).doctor_label, prediction_id: d.prediction!.id } }
          : undefined,
      ({ url }) => (url.pathname === `/api/v1/detections/${d.id}` ? d : undefined),
      ...common(d),
    ]);
    const { container } = renderApp(`/dokter/rekaman/${d.id}`);
    await screen.findByRole("heading", { name: "Hasil AI" });
    expect(screen.getAllByText("91,23%").length).toBeGreaterThan(0);
    expect(screen.getByText("ast-heart-sounds-v1")).toBeInTheDocument();
    expect(screen.getByText("0c01acc")).toBeInTheDocument();
    expect(screen.getByText("Probabilitas per jendela (2)")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Putar rekaman" })).toBeEnabled());
    await expectNoAxeViolations(container);

    const form = screen.getByRole("group", { name: "Penilaian Anda" });
    await userEvent.click(within(form).getByRole("radio", { name: /^Normal$/ }));
    await userEvent.type(screen.getByLabelText(/Catatan untuk pasien/), "Terdengar normal.");
    await userEvent.click(screen.getByRole("button", { name: "Simpan verifikasi" }));
    await waitFor(() => expect(calls.some((c) => c.method === "PATCH")).toBe(true));
    expect(calls.find((c) => c.method === "PATCH")?.body).toEqual({ verification_status: "verified", doctor_label: "normal", doctor_note: "Terdengar normal." });
  });

  it("asks before re-running the model", async () => {
    const d = makeDetection();
    const queued = { ...d, prediction_job: { status: "queued" as const, trigger: "repredict" as const, attempts: 0, max_attempts: 5, next_attempt_at: null, last_error_code: null } };
    let requested = false;
    const { calls } = mockFetch([
      session(makeUser("doctor")),
      ({ method, url }) => {
        if (method !== "POST" || url.pathname !== `/api/v1/detections/${d.id}/repredict`) return undefined;
        requested = true;
        return new Response(JSON.stringify(queued), { status: 202 });
      },
      ({ url }) => (url.pathname === `/api/v1/detections/${d.id}` ? (requested ? queued : d) : undefined),
      ...common(d),
    ]);
    renderApp(`/dokter/rekaman/${d.id}`);
    await userEvent.click(await screen.findByRole("button", { name: "Analisis ulang" }));
    const dialog = await screen.findByRole("dialog", { name: "Analisis ulang rekaman ini?" });
    expect(calls.some((c) => c.url.endsWith("/repredict"))).toBe(false);
    await userEvent.click(within(dialog).getByRole("button", { name: "Analisis ulang" }));
    await screen.findByText(/Analisis ulang sedang berjalan/);
    expect(calls.some((c) => c.method === "POST" && c.url.endsWith("/repredict"))).toBe(true);
  });
});

describe("admin", () => {
  it("can read a recording but has no verification form or re-analysis", async () => {
    const d = makeDetection();
    mockFetch([session(makeUser("admin")), ({ url }) => (url.pathname === `/api/v1/detections/${d.id}` ? d : undefined), ...common(d)]);
    renderApp(`/admin/rekaman/${d.id}`);
    await screen.findByRole("heading", { name: "Hasil AI" });
    expect(screen.getByText(/Mode baca/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Simpan verifikasi" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Analisis ulang" })).toBeNull();
  });

  it("creates a doctor account", async () => {
    const { calls } = mockFetch([
      session(makeUser("admin")),
      ({ method, url }) => (method === "POST" && url.pathname === "/api/v1/auth/admin/doctors" ? new Response(JSON.stringify(makeUser("doctor")), { status: 201 }) : undefined),
      ({ url }) => (url.pathname === "/api/v1/auth/admin/doctors" ? { items: [], total: 0, limit: 20, offset: 0 } : undefined),
    ]);
    const { container } = renderApp("/admin/dokter");
    await userEvent.click(await screen.findByRole("button", { name: "Tambah dokter" }));
    const dialog = await screen.findByRole("dialog", { name: "Tambah dokter" });
    await userEvent.type(within(dialog).getByLabelText("Nama lengkap"), "dr. Rina");
    await userEvent.type(within(dialog).getByLabelText("Email"), "rina@klinik.id");
    await userEvent.type(within(dialog).getByLabelText("Kata sandi awal"), "Sangat-Kuat-2026");
    await userEvent.type(within(dialog).getByLabelText(/Nomor STR/), "STR-99");
    await expectNoAxeViolations(container);
    await userEvent.click(within(dialog).getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(calls.some((c) => c.method === "POST" && c.url === "/api/v1/auth/admin/doctors")).toBe(true));
    expect(calls.find((c) => c.method === "POST" && c.url === "/api/v1/auth/admin/doctors")?.body).toEqual({
      full_name: "dr. Rina",
      email: "rina@klinik.id",
      password: "Sangat-Kuat-2026",
      str_number: "STR-99",
    });
  });
});
