import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { expectNoAxeViolations, makeDetection, makeUser, mockFetch, renderApp, session } from "../../test/utils";

afterEach(() => vi.unstubAllGlobals());

const DISCLAIMER = "Hasil AI adalah alat bantu, bukan diagnosis medis. Konsultasikan dengan dokter.";

function audio() {
  return ({ url }: { url: URL }) =>
    url.pathname.startsWith("/myoscope-audio/") ? new Response(new Uint8Array(64), { status: 200, headers: { "Content-Type": "audio/wav" } }) : undefined;
}

describe("patient result", () => {
  it("shows the label as icon and text, the disclaimer right under it, the doctor note and whole percentages", async () => {
    const d = makeDetection({
      verification: { status: "verified", verification_id: "v1", verified_by: "d1", verified_at: "2026-12-20T06:10:00Z", doctor_label: "abnormal", prediction_id: "p1" },
      doctor_note: { text: "Mohon datang ke poli jantung minggu ini.", updated_by: "d1", updated_at: "2026-12-20T06:10:00Z" },
    });
    mockFetch([session(makeUser("patient")), audio(), ({ url }) => (url.pathname === `/api/v1/detections/${d.id}` ? d : undefined)]);
    const { container } = renderApp(`/pasien/hasil/${d.id}`);

    const panel = await screen.findByRole("region", { name: /berbeda dari pola normal/ });
    expect(within(panel).getByText("Tidak normal")).toBeInTheDocument();
    expect(within(panel).getByText("Tidak normal").parentElement?.querySelector("svg")).not.toBeNull();
    expect(within(panel).getByText("Ditinjau dokter")).toBeInTheDocument();
    // The disclaimer follows the result panel directly.
    expect(panel.nextElementSibling).toHaveTextContent(DISCLAIMER);
    expect(screen.getByText("Mohon datang ke poli jantung minggu ini.")).toBeInTheDocument();
    // Whole percentages for patients: in the confidence ring and in the bars.
    expect(within(panel).getByText("91%")).toBeInTheDocument();
    expect(screen.getAllByText("91%")).toHaveLength(2);
    expect(screen.queryByText("91,23%")).toBeNull();
    expect(screen.getByText("1.0.0")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Putar rekaman" })).toBeEnabled());
    await expectNoAxeViolations(container);
  });

  it("explains a pending analysis and polls", async () => {
    const d = makeDetection({ status: "pending", prediction: null, prediction_job: { status: "queued", trigger: "upload", attempts: 0, max_attempts: 5, next_attempt_at: null, last_error_code: null } });
    mockFetch([session(makeUser("patient")), audio(), ({ url }) => (url.pathname === `/api/v1/detections/${d.id}` ? d : undefined)]);
    renderApp(`/pasien/hasil/${d.id}`);
    expect(await screen.findByText("AI sedang menganalisis rekaman Anda.")).toBeInTheDocument();
    expect(screen.getByText("Sedang dianalisis")).toBeInTheDocument();
    expect(screen.getByText(DISCLAIMER)).toBeInTheDocument();
  });

  it("asks for a new recording when the AI says the recording is not clear", async () => {
    const d = makeDetection({ prediction: { ...makeDetection().prediction!, label: "poor_quality", probabilities: { normal: 0.1, abnormal: 0.1, poor_quality: 0.8 } } });
    mockFetch([session(makeUser("patient")), audio(), ({ url }) => (url.pathname === `/api/v1/detections/${d.id}` ? d : undefined)]);
    renderApp(`/pasien/hasil/${d.id}`);
    expect(await screen.findByRole("heading", { name: "Rekaman kurang jelas untuk dianalisis." })).toBeInTheDocument();
    expect(screen.getByText(/Rekam ulang di tempat tenang/)).toBeInTheDocument();
  });

  it("deletes a recording after confirmation", async () => {
    const d = makeDetection();
    const { calls } = mockFetch([
      session(makeUser("patient")),
      audio(),
      ({ method, url }) => (method === "DELETE" && url.pathname === `/api/v1/detections/${d.id}` ? new Response(null, { status: 204 }) : undefined),
      ({ url }) => (url.pathname === `/api/v1/detections/${d.id}` ? d : undefined),
      ({ url }) => (url.pathname === "/api/v1/detections" ? { items: [], total: 0, limit: 20, offset: 0 } : undefined),
    ]);
    const { router } = renderApp(`/pasien/hasil/${d.id}`);
    await userEvent.click(await screen.findByRole("button", { name: "Hapus rekaman" }));
    const dialog = await screen.findByRole("dialog", { name: "Hapus rekaman ini?" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Hapus" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/pasien/riwayat"));
    expect(calls.some((c) => c.method === "DELETE")).toBe(true);
  });
});

describe("patient home", () => {
  it("lists recent recordings with result and review status, and the upload area", async () => {
    const items = [
      makeDetection(),
      makeDetection({ id: "c", status: "pending", prediction: null }),
      makeDetection({
        id: "e",
        prediction: { ...makeDetection().prediction!, label: "normal" },
        verification: { status: "verified", verification_id: "v", verified_by: "d", verified_at: "2026-12-20T06:00:00Z", doctor_label: "normal", prediction_id: "p" },
      }),
    ];
    mockFetch([
      session(makeUser("patient")),
      ({ url }) => (url.pathname === "/api/v1/detections/stats" ? { total: 3, by_label: { normal: 1, abnormal: 1 }, normal: 1, abnormal: 1, verified: 1, unverified: 2, pending: 1, failed: 0, latest: null } : undefined),
      ({ url }) => (url.pathname === "/api/v1/detections" ? { items, total: 3, limit: 5, offset: 0 } : undefined),
    ]);
    const { container } = renderApp("/pasien");
    await screen.findByRole("heading", { name: "Rekaman terakhir" });
    const list = await screen.findAllByRole("link", { name: /Lihat hasil/ });
    expect(list).toHaveLength(3);
    expect(list[0]).toHaveTextContent("Tidak normal");
    expect(list[1]).toHaveTextContent("Sedang dianalisis");
    expect(list[2]).toHaveTextContent("Ditinjau dokter");
    expect(screen.getByRole("button", { name: "Pilih file" })).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });
});
